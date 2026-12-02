import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import User from "@/lib/User";
import GeneratedLink from "@/models/GeneratedLink";
import { exec } from "child_process";
import path from "path";
import util from "util";
import fs from "fs";
import crypto from "crypto";

const execPromise = util.promisify(exec);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)); // 🚀 API ব্লক এড়ানোর জন্য Sleep ফাংশন

const taskQueue = [];
let isProcessing = false;

const processNextInQueue = async () => {
  if (isProcessing || taskQueue.length === 0) return;
  isProcessing = true;
  const currentTask = taskQueue.shift();
  try { await currentTask(); } catch (error) { console.error("[Queue Error]", error); }
  isProcessing = false;
  processNextInQueue();
};

export async function POST(req) {
  try {
    const { videoUrl, folderId, email, customName } = await req.json();

    if (!videoUrl || !email) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const trimmedUrl = videoUrl.trim();
    const isDriveLink =
      /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([a-zA-Z0-9_-]+)/.test(trimmedUrl) ||
      /^[a-zA-Z0-9_-]{25,}$/.test(trimmedUrl);

    if (!isDriveLink) {
      return NextResponse.json({ error: "Please provide a valid Google Drive link or File ID." }, { status: 400 });
    }

    await connectDB();
    const user = await User.findOne({ email });

    if (!user || !user.refreshToken) {
      return NextResponse.json({ error: "Refresh Token missing. Please Logout and Login again." }, { status: 401 });
    }

    const jobId = crypto.randomUUID();
    await GeneratedLink.create({
      jobId,
      userEmail: email,
      status: "processing"
    });

    const pythonScriptPath = path.join(process.cwd(), "main.py");
    let pythonExecutable = "python3";
    const venvPythonPath = path.join(process.cwd(), "venv", "bin", "python3");
    if (fs.existsSync(venvPythonPath)) pythonExecutable = venvPythonPath;

    // 🚀 এখানে baseUrl এবং কমান্ড আপডেট করা হয়েছে যাতে পাইথন লাইভ আপডেট পাঠাতে পারে
    const baseUrl =
      process.env.NEXT_PUBLIC_BASE_URL ||
      (process.env.NEXTAUTH_URL ? process.env.NEXTAUTH_URL.replace(/\/+$/, "") : `http://localhost:${process.env.PORT || 3000}`);
    const command = `"${pythonExecutable}" "${pythonScriptPath}" --url "${videoUrl}" --folder "${folderId || ''}" --refresh_token "${user.refreshToken}" --client_id "${process.env.GOOGLE_CLIENT_ID}" --client_secret "${process.env.GOOGLE_CLIENT_SECRET}" --custom_name "${customName || ''}" --api_url "${baseUrl}" --job_id "${jobId}"`;

    taskQueue.push(async () => {
      console.log(`[Queue] Starting job ${jobId} for: ${email}`);
      try {
        const { stdout, stderr } = await execPromise(command, { maxBuffer: 1024 * 1024 * 50 });

        const match = stdout.match(/__FINAL_RESULT_ARRAY__=(.+)/);

        if (match && match[1]) {
          const processedQualities = JSON.parse(match[1]);

          if (processedQualities.length === 0) throw new Error("No qualities generated");

          const finalQualitiesArray = [];
          let mainMovieName = processedQualities[0].movieName;

          //  ১. শুধুমাতর পলেয়ার (Abyss) এ জন্য মাস্টর আইডি নেবো
          const masterDriveId = processedQualities[0].driveId;
          let masterAbyssId = null;

          console.log(`[API Queue] Fetching Abyss Player ID ONLY ONCE for Master ID: ${masterDriveId}`);

          // 🟢 Abyss Upload (আগে email/password দিয়ে login token নেবে, না থাকলে ABYSS_API_KEY)
          if ((process.env.ABYSS_EMAIL && process.env.ABYSS_PASSWORD) || process.env.ABYSS_API_KEY) {
            try {
              const abyssApiBase = (process.env.ABYSS_API_BASE || 'https://api.abyss.to').replace(/\/+$/, '');
              let abyssToken = null;

              if (process.env.ABYSS_EMAIL && process.env.ABYSS_PASSWORD) {
                const authRes = await fetch(`${abyssApiBase}/auth/login`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ email: process.env.ABYSS_EMAIL, password: process.env.ABYSS_PASSWORD })
                });
                const authData = await authRes.json();
                if (authData?.token) abyssToken = authData.token;
                else console.error("[Abyss Auth Failed]", authData);
              }

              if (!abyssToken && process.env.ABYSS_API_KEY) {
                abyssToken = process.env.ABYSS_API_KEY;
              }

              if (abyssToken) {
                const abyssRes = await fetch(`${abyssApiBase}/v1/remote/drive/${masterDriveId}`, {
                  method: 'POST',
                  headers: { 'Authorization': `Bearer ${abyssToken}`, 'Content-Type': 'application/json' }
                });
                const abyssText = await abyssRes.text();
                if (abyssRes.ok) {
                  const abyssDataFinal = JSON.parse(abyssText);
                  masterAbyssId = abyssDataFinal?.id || abyssDataFinal?.slug || null;
                  if (!masterAbyssId) {
                    console.error("[Abyss Unexpected Response]", abyssDataFinal);
                  } else {
                    // Abyss অনেক সময় duplicate/remote job ID রিটার্ন করে; তাই /v1/resources থেকে আসল playable ID যাচাই করা হচ্ছে
                    await sleep(2500);
                    try {
                      const resList = await fetch(`${abyssApiBase}/v1/resources?maxResults=5`, {
                        headers: { 'Authorization': `Bearer ${abyssToken}` }
                      });
                      if (resList.ok) {
                        const listData = await resList.json();
                        const items = Array.isArray(listData?.items) ? listData.items : [];
                        const exactMatch = items.find((item) => !item.isDir && item.id === masterAbyssId);
                        if (!exactMatch && items.length > 0) {
                          const recentReady = items.find(
                            (item) => !item.isDir && item.status === "ready" &&
                              (Date.now() - new Date(item.updatedAt || item.createdAt).getTime()) < 120000
                          );
                          if (recentReady?.id) {
                            console.log(`[Abyss] Resolved temporary ID ${masterAbyssId} -> ${recentReady.id}`);
                            masterAbyssId = recentReady.id;
                          }
                        }
                      }
                    } catch (lookupErr) {
                      console.error("[Abyss Resource Lookup Error]", lookupErr?.message || lookupErr);
                    }
                  }
                } else {
                  console.error(`[Abyss Upload Failed ${abyssRes.status}]`, abyssText);
                }
              }
            } catch (e) {
              console.error("Abyss Failed", e?.message || e);
            }
          }

          // 🚀 ২. এার লুপ ালি়ে বাকি API গুো কোয়ালট অনুযায়ী চ করবো
          for (let i = 0; i < processedQualities.length; i++) {
            const q = processedQualities[i];
            const currentDriveId = q.driveId;

            let dlDokanLink = "Failed", gcloudLink = "Failed", driveCloudLink = "Failed";
            const gofileBase = process.env.GOFILE_CUSTOM_SCRIPT || 'https://d.instantdl.cfd/dokan/gofile.php';
            const gofileLink = `${gofileBase}?drive_id=${currentDriveId}`;

            console.log(`[API Queue] Fetching Download APIs for Quality: ${q.quality}`);

            // 🟢 DL Dokan API (প্রতিটা ক়ালিটির জনয আলাদা)
            try {
              if (process.env.DL_DOKAN_API_KEY) {
                const dlDokanBase = process.env.DL_DOKAN_API_BASE || 'https://dldokan.com';
                const dlApiUrl = `${dlDokanBase}/userapi/?api_key=${process.env.DL_DOKAN_API_KEY}&drive_id=${currentDriveId}`;
                const dlRes = await fetch(dlApiUrl);
                const dlData = await dlRes.json();
                if (dlData?.success && dlData?.data?.download_url) dlDokanLink = dlData.data.download_url;
              }
            } catch (err) { }

            // 🟢 Drive Cloud API (FilePress / Filebee API Integration)
            try {
              if (process.env.DRIVE_CLOUD_API_KEY) {
                const filebeeDomain = process.env.DRIVE_CLOUD_API_BASE || "https://filebee.xyz";

                const dcRes = await fetch(`${filebeeDomain}/api/v1/file/add`, {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json"
                  },
                  body: JSON.stringify({
                    key: process.env.DRIVE_CLOUD_API_KEY,
                    id: currentDriveId,
                    genre: "movie", // অপশনাল, মুভির জন্য ফিক্সড রাখলাম
                    isAutoUploadToStream: true
                  })
                });

                const dcData = await dcRes.json();

                // FilePress এর রেসপন্স থেকে _id নিয়ে লিংক ৈরি করা
                if (dcData && dcData.status === true && dcData.data && dcData.data._id) {
                  driveCloudLink = `${filebeeDomain}/file/${dcData.data._id}`;
                } else {
                  driveCloudLink = "Error";
                }
              }
            } catch (err) {
              driveCloudLink = "Error";
            }

            //  G Cloud API (প্রিটা কোয়ালটির জন্য আলদা)
            try {
              if (process.env.GCLOUD_API_KEY) {
                const gcloudBase = (process.env.GCLOUD_API_BASE || 'https://gcloud.cyou').replace(/\/+$/, '');
                const gcApiUrl = `${gcloudBase}/api/v1/create/?drive_id=${currentDriveId}&api_key=${process.env.GCLOUD_API_KEY}`;
                const gcRes = await fetch(gcApiUrl);
                const gcData = await gcRes.json();
                const gcUrl = gcData?.data?.download_url || gcData?.data?.url || gcData?.download_url || gcData?.url;
                if (gcUrl) {
                  gcloudLink = gcUrl;
                } else {
                  console.error("[GCloud API Unexpected Response]", gcData);
                }
              }
            } catch (err) {
              console.error("[GCloud API Error]", err?.message || err);
            }

            finalQualitiesArray.push({
              quality: q.quality,
              fileSize: q.fileSize,
              driveId: currentDriveId,
              driveLink: q.driveLink,
              abyssId: masterAbyssId,           // 🚀 শুধ প্লে়ারট মাস্টার থেে কপি কর হল
              gofileLink: gofileLink,
              dlDokanLink: dlDokanLink,         // 🟢 আলাদা কোয়ালিটর লিংক
              driveCloudLink: driveCloudLink,   // 🟢 আলাদ কোয়ালিটি লংক
              gcloudLink: gcloudLink            // 🟢 আলাদা ক়ালিটির লি
            });

            // ⚠️ API বল এড়াতে পরত রিকোয়স্টর পর ৩.৫ সেকেন্ডের বরেক
            if (i < processedQualities.length - 1) {
              await sleep(3500);
            }
          }

          // 🗄️ Database Update
          await GeneratedLink.findOneAndUpdate(
            { jobId },
            {
              status: "completed",
              movieName: mainMovieName,
              qualities: finalQualitiesArray,
              driveLink: finalQualitiesArray[0].driveLink,
              gcloudLink: finalQualitiesArray[0].gcloudLink,
              abyssId: masterAbyssId,
              fileSize: finalQualitiesArray[0].fileSize,
            }
          );
          console.log(`[Queue Success] Job ${jobId} Completed Properly with individual download links!`);
        } else {
          throw new Error("Python script failed to return qualities array.");
        }
      } catch (error) {
        console.error(`[Queue Error] Job ${jobId} Failed! Reason:`, error.message || error);
        await GeneratedLink.findOneAndUpdate({ jobId }, { status: "failed", movieName: "Process Failed!" });
      }
    });

    processNextInQueue();
    return NextResponse.json({ success: true, jobId, message: "Processing started in background!" }, { status: 200 });

  } catch (error) {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}