"use client";
import { useState, useEffect } from "react";
import { useParams, useSearchParams } from "next/navigation";

export default function PublicSharePage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const id = params?.id;
  const requestedQuality = searchParams?.get("q");
  
  const [movie, setMovie] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [showToast, setShowToast] = useState(false);

  // 📊 24h, 7d, Total Stats Counter State
  const [stats, setStats] = useState({
    h24: 16,
    d7: 17,
    total: 2090
  });

  useEffect(() => {
    if (id) {
      fetch(`/api/share?id=${id}`)
        .then((res) => res.json())
        .then((data) => {
          if (data.success) setMovie(data.movie);
          setLoading(false);
        })
        .catch(() => setLoading(false));
    }
  }, [id]);

  const triggerToast = (msg) => {
    setToastMsg(msg);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 1300);
  };

  const handleCopy = () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    navigator.clipboard.writeText(url);
    setCopied(true);
    triggerToast("Link Copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  const isValidLink = (link) => {
    if (!link || typeof link !== "string") return false;
    const trimmed = link.trim();
    if (
      !trimmed ||
      trimmed === "#" ||
      trimmed === "Failed" ||
      trimmed === "Error" ||
      trimmed === "Not generated" ||
      trimmed === "Not found"
    ) {
      return false;
    }
    return trimmed.startsWith("http://") || trimmed.startsWith("https://");
  };

  const handleLinkClick = (e, link) => {
    if (!isValidLink(link)) {
      e.preventDefault();
      alert("⚠️ Link Not Found! সার্ভার আপডেট চলছে, একটু পর আবার চেষ্টা করুন।");
    } else {
      setStats((prev) => ({
        h24: prev.h24 + 1,
        d7: prev.d7 + 1,
        total: prev.total + 1
      }));
    }
  };

  const formatTotalCount = (num) => {
    if (num >= 1000) return (num / 1000).toFixed(2) + "K";
    return num;
  };

  const getAbyssEmbedUrl = (abyssId) => {
    if (!abyssId) return "";
    return `https://abyssplayer.com/${abyssId}`; 
  };

  const getDirectDownloadUrl = (url) => {
    if (!url || url === "Failed" || url === "Error") return "#";
    const match = url.match(/[-\w]{25,}/);
    if (match && match[0]) {
      const driveId = match[0].trim();
      try {
        const encodedId = btoa(driveId);
        return `https://d.instantdl.cfd/dokan/directcloud.php/${encodedId}`;
      } catch (e) {
        return url;
      }
    }
    return url;
  };

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#f6f8fe" }}>
        <div style={{ color: "#4266e5", fontSize: "18px", fontWeight: "bold", animation: "pulse 1.5s infinite" }}>
          Loading MovieNewsBD Cloud...
        </div>
      </div>
    );
  }

  if (!movie) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#f6f8fe", color: "#ef4444" }}>
        <h2>❌ Link Expired or Movie Not Found!</h2>
      </div>
    );
  }

  let qData = null;
  if (movie.qualities && movie.qualities.length > 0) {
    if (requestedQuality) {
      qData = movie.qualities.find(q => q.quality === requestedQuality);
      if (!qData) qData = movie.qualities[0]; 
    } else {
      qData = movie.qualities[0];
    }
  } else {
    qData = {
      quality: "Default",
      movieName: movie.movieName,
      fileSize: movie.fileSize,
      abyssId: movie.abyssId,
      driveLink: movie.driveLink,
      dlDokanLink: movie.dlDokanLink,
      gofileLink: movie.gofileLink,
      driveCloudLink: movie.driveCloudLink,
      gcloudLink: movie.gcloudLink
    };
  }

  // 🚀 File Type একদম ফিক্সড করে দেওয়া হলো
  const fileType = "video/x-matroska";
  
  const dateObj = movie.createdAt ? new Date(movie.createdAt) : new Date();
  const formattedDate = dateObj.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  const displayTitle = movie.movieName 
    ? movie.movieName.replace(/(4K|1080p|720p|480p)/, qData.quality !== "Default" ? qData.quality : "")
    : "MovieNewsBD Exclusive";

  const hasGcloudLink = isValidLink(qData.gcloudLink);
  const hasAbyssPlayer = Boolean(
    qData.abyssId && qData.abyssId !== "Failed" && qData.abyssId !== "Error"
  );

  return (
    <>
      <link href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;700;800&display=swap" rel="stylesheet" />
      <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet" />
      <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/5.15.4/css/all.min.css" />

      <div className="wrap">
        
        {/* Topbar - ডানদিকে */}
        <div className="topbar">
          <div className="hero">
            <span className="dot green"></span>
            <div className="fw-bold">
              <a href="#" style={{ color: 'inherit', textDecoration: 'none' }}>
                MovieNewsBD Cloud Downloader!
              </a>
            </div>
          </div>
        </div>

        {/* Card 1: File Info & Compact Stats */}
        <div className="card mb-3">
          <div className="card-head text-center">{displayTitle}</div>
          <div className="card-body p-0">
            <ul className="list-group list-group-flush">
              <li className="list-group-item d-flex justify-content-between">
                <span>Quality</span>
                <span className="fw-bold text-danger">{qData.quality}</span>
              </li>
              <li className="list-group-item d-flex justify-content-between">
                <span>File Size</span>
                <span className="fw-bold">{qData.fileSize || "Unknown"}</span>
              </li>
              {/* 🚀 Fixed File Type Display */}
              <li className="list-group-item d-flex justify-content-between">
                <span>File Type</span>
                <span className="fw-bold text-primary">{fileType}</span>
              </li>
              <li className="list-group-item d-flex justify-content-between">
                <span>Share Date</span>
                <span className="fw-bold">{formattedDate}</span>
              </li>
            </ul>

            <div className="d-flex justify-content-between text-center py-3 bg-light stats-compact">
              <div className="flex-fill">
                <span className="badge badge-slim bg-secondary" title="Based on last 24h downloads">
                  <i className="fa fa-bolt me-1"></i>24h • NORMAL
                </span>
                <div className="stat-num">{stats.h24}</div>
              </div>
              <div className="flex-fill">
                <span className="badge badge-slim bg-success">
                  <i className="fa fa-calendar-week me-1"></i>7d
                </span>
                <div className="stat-num">{stats.d7}</div>
              </div>
              <div className="flex-fill">
                <span className="badge badge-slim bg-primary">
                  <i className="fa fa-download me-1"></i>Total
                </span>
                <div className="stat-num">{formatTotalCount(stats.total)}</div>
              </div>
            </div>
          </div>
        </div>

        {/* JW Player Card */}
        {hasAbyssPlayer && (
          <div className={`jw-card ${isPlaying ? 'open' : ''}`} id="jwCard">
            <div className="jw-head">
              <div className="jw-title"><i className="fa fa-video-camera"></i> <span>Watch Online</span></div>
              <button 
                id="openPlayerBtn" 
                type="button" 
                className="jw-playbtn" 
                aria-label="Play"
                onClick={() => setIsPlaying(!isPlaying)}
              >
                <i className={`fa ${isPlaying ? 'fa-times' : 'fa-play'}`}></i> {isPlaying ? 'Close' : 'Play'}
              </button>
            </div>
            
            <div className="jw-body" style={{ display: isPlaying ? 'block' : 'none' }}>
              <div className="jw-wrap">
                <iframe
                  src={getAbyssEmbedUrl(qData.abyssId)}
                  allowFullScreen={true}
                  webkitallowfullscreen="true"
                  mozallowfullscreen="true"
                ></iframe>
              </div>
            </div>
          </div>
        )}

        {/* Download Link Notice Header */}
        <div className="text-center my-3">
          <div className="section-title">Download Link Generated</div>
          <div className="note mt-2" style={{ fontSize: '11px' }}>⚡ কোনো একটি সার্ভার SLOW কাজ করলে, অন্য অপশন ব্যবহার করুন 🔄</div>
        </div>

        {/* High-Speed Download Buttons (Only G Cloud) */}
        <div className="big-cta d-grid gap-3 mb-4 uppercase">
          <h6 className="fw-bold text-success text-center mb-2">🚀 High-Speed Server 👇</h6>

          {hasGcloudLink ? (
            <a href={qData.gcloudLink} onClick={(e) => handleLinkClick(e, qData.gcloudLink)} target="_blank" rel="noreferrer" className="btn btn-ultra w-100">
              <span><i className="fa fa-server me-2"></i> ⚡ G Cloud [10Gbps]</span>
              <span><span className="badge rounded-pill bg-dark align-middle me-2" style={{ background: '#0f172a' }}>ULTRA</span> <i className="fas fa-cloud-download-alt"></i></span>
            </a>
          ) : (
            <div className="note text-center">⚠️ No download link is available for this file right now.</div>
          )}
        </div>

        {/* Copy Link Card */}
        <div className="card mt-4 mb-2" style={{ borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', maxWidth: '800px', margin: '0 auto' }}>
          <div className="card-body p-3">
            <input
              id="copyTarget"
              type="text"
              className="form-control mb-3"
              value={typeof window !== "undefined" ? window.location.href : ""}
              readOnly
              onClick={handleCopy}
              style={{ textAlign: 'left', cursor: 'pointer', fontSize: '13.5px', color: '#475569' }}
            />
            <button 
              className="btn w-100 justify-content-center" 
              onClick={handleCopy} 
              style={{ background: '#3b82f6', color: '#fff', borderRadius: '6px', border: 'none', boxShadow: 'none', padding: '10px', fontSize: '15px' }}
            >
              <span><i className="fa fa-copy me-2"></i> Copy Link</span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="text-center mb-3 mt-3" style={{ fontSize: '13.5px', fontWeight: 600 }}>
          Made with <span style={{ color: '#ef4444' }}>❤</span> by MovieNewsBD
        </div>

      </div>

      {/* Toast Popup Notification */}
      <div id="toast" className={`toast-lite ${showToast ? 'show' : ''}`} role="status" aria-live="polite">
        {toastMsg}
      </div>

      {/* CSS Code */}
      <style dangerouslySetInnerHTML={{ __html: `
        :root {
          --blue: #4266e5; --cyan: #16c2ff; --lime: #dafe27; --text: #1e293b; --muted: #6b7280;
          --soft: #f6f8fe; --card: #fff; --row: #f9fbff; --success: #16a34a;
          --glowC: 0 10px 28px rgba(22,194,255,.35); --glowL: 0 12px 28px rgba(218,254,39,.4);
        }
        body { font-family: 'Nunito', sans-serif; background: var(--soft); color: var(--text); min-height: 100vh; margin: 0; padding: 0; }
        .wrap { max-width: 1100px; margin: auto; padding: 18px; box-sizing: border-box; }
        
        .topbar { display: flex; justify-content: flex-end; gap: 12px; font-size: .9rem; color: var(--muted); }
        .topbar a { color: #60708a; text-decoration: none; }
        .hero { display: flex; align-items: center; gap: 10px; margin: 8px 0 14px; }
        .hero .dot { width: 10px; height: 10px; border-radius: 999px; animation: pulse 1.5s infinite; }
        .dot.green { background: #22c55e; box-shadow: 0 0 10px #22c55e; }
        
        @keyframes pulse { 0%, 100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.3); opacity: .6; } }

        .card { background: var(--card); border: 1px solid #e6e9f2; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.02); }
        .card-head { background: var(--blue); color: #fff; font-weight: 800; padding: 12px 16px; font-size: 1.05rem; }
        .list-group-item { background: var(--card); border-bottom: 1px solid #eef1f7; color: #334155; padding: 12px 16px; font-size: 15px; }
        .list-group-item:nth-child(odd) { background: var(--row); }

        /* Button Core */
        .btn {
          border-radius: 10px; font-weight: 800; letter-spacing: .2px; border: 1px solid transparent;
          transition: box-shadow .15s ease, transform .06s ease, filter .15s ease; cursor: pointer;
          display: flex; align-items: center; justify-content: space-between; text-decoration: none; box-sizing: border-box;
          padding: 14px 18px; font-size: 15.5px;
        }
        .btn:hover { box-shadow: 0 6px 18px rgba(0,0,0,.2), inset 0 0 0 1000px rgba(255,255,255,.06); filter: brightness(1.05); }
        .btn:active { transform: translateY(1px) scale(.98); box-shadow: 0 3px 10px rgba(0,0,0,.25), inset 0 0 0 1000px rgba(0,0,0,.12); filter: brightness(.96); }

        /* Button color classes */
        .btn-instant { background: #4f46e5; color: #fff; box-shadow: 0 10px 24px rgba(79,70,229,.28); }
        .btn-cloud { background: #1e293b; color: #fff; }
        .btn-direct { background: teal; color: #fff; }
        .btn-work { background: #0d6efd; color: #fff; }
        .btn-ultra { background: var(--lime); color: #0f172a; box-shadow: var(--glowL); }

        .big-cta { max-width: 580px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
        .uppercase { text-transform: uppercase; }

        .section-title { color: var(--success); font-weight: 800; font-size: 1.5rem; }
        .note { background: #e6f7ec; border: 1px solid #c7ebd2; font-weight: 800; color: #14532d; border-radius: 10px; padding: 12px; font-size: 12.5px; }

        /* Toast */
        .toast-lite {
          position: fixed; left: 50%; top: 90px; transform: translateX(-50%);
          background: #111827; color: #e5e7eb; border: 1px solid rgba(255,255,255,.08);
          border-radius: 12px; padding: 10px 14px; font-weight: 800; z-index: 9999;
          opacity: 0; pointer-events: none; transition: opacity .18s ease; box-shadow: 0 10px 25px rgba(0,0,0,0.25);
        }
        .toast-lite.show { opacity: 1; }

        /* Stats */
        .badge-slim { padding: .45rem .75rem; border-radius: 50rem; font-weight: 800; letter-spacing: .5px; }
        .stat-num { font-weight: 800; font-size: 1rem; line-height: 1; margin-top: .25rem; }
        .stats-compact { gap: .75rem; }
        @media (min-width: 576px) { .stat-num { font-size: 1.15rem; } }

        /* JW Player Card */
        .jw-card { margin-bottom: 16px; border: 1px solid rgba(255,255,255,.08); border-radius: 12px; overflow: hidden; background: #16c2ff; box-shadow: var(--glowC); }
        .jw-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 12px 16px; font-weight: 800; color: #000; font-size: 15px; }
        .jw-playbtn { display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; border-radius: 9999px; background: #000; color: #16c2ff; border: 0; cursor: pointer; font-weight: 700; box-shadow: 0 0 12px rgba(22,194,255,.8), 0 0 20px rgba(22,194,255,.5); transition: .25s; font-size: 13px; }
        .jw-playbtn:hover { transform: scale(1.08); box-shadow: 0 0 18px rgba(22,194,255,.9), 0 0 28px rgba(22,194,255,.6); }
        .jw-body { background: #000; }
        .jw-wrap { position: relative; overflow: hidden; border-radius: 0 0 12px 12px; background: #000; padding-bottom: 56.25%; }
        .jw-wrap iframe { position: absolute; top: 0; left: 0; width: 100%; height: 100%; border: none; }

        .form-control { width: 100%; border: 1px solid #e2e8f0; background: #f8fafc; border-radius: 8px; padding: 12px; font-size: 13px; color: #64748b; outline: none; text-align: center; transition: border-color 0.2s; }
        .form-control:focus { border-color: #3b82f6; }

        @media (max-width: 600px) {
          .wrap { padding: 12px; }
          .btn { font-size: 13.5px; padding: 12px 14px; }
          .stat-num { font-size: 1.05rem; }
        }
      `}} />
    </>
  );
}