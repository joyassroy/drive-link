import os
import re
import io
import time
import requests
import subprocess
import urllib.parse
import argparse
import uuid
import json
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload, MediaIoBaseDownload
from googleapiclient.errors import HttpError

# 🚀 রিয়েল-টাইম প্রোগ্রেস API তে পাঠানোর াংশন
def send_progress(api_url, job_id, progress, stage):
    if not api_url or not job_id: 
        return
    try:
        base_url = api_url.rstrip('/')
        requests.post(f"{base_url}/api/update-progress", json={
            "jobId": job_id,
            "progress": int(progress),
            "currentStage": stage
        }, timeout=3)
    except Exception as e:
        pass 

# 🚀 FFmpeg এর আসল পার্সেনটেজ ট্র্যা করার ফাংশন
def run_ffmpeg_tracked(cmd, duration, api_url, job_id, stage, start_pct, end_pct):
    send_progress(api_url, job_id, start_pct, stage)
    process = subprocess.Popen(cmd, shell=True, stderr=subprocess.PIPE, universal_newlines=True)
    last_report = time.time()
    
    for line in process.stderr:
        if time.time() - last_report > 2: 
            match = re.search(r"time=\s*(\d+):(\d+):(\d+\.\d+)", line)
            if match and duration > 0:
                h, m, s = map(float, match.groups())
                curr_time = h*3600 + m*60 + s
                pct = int(start_pct + ((curr_time / duration) * (end_pct - start_pct)))
                send_progress(api_url, job_id, min(pct, end_pct), stage)
                last_report = time.time()
                
    process.wait()
    send_progress(api_url, job_id, end_pct, stage)

class HeadlessDriveManager:
    def __init__(self, client_id, client_secret, refresh_token):
        self.scopes = ['https://www.googleapis.com/auth/drive']
        self.service = self._authenticate_headless(client_id, client_secret, refresh_token)

    def _authenticate_headless(self, client_id, client_secret, refresh_token):
        try:
            creds = Credentials(
                token=None,
                refresh_token=refresh_token,
                token_uri="https://oauth2.googleapis.com/token",
                client_id=client_id,
                client_secret=client_secret,
                scopes=self.scopes
            )
            return build('drive', 'v3', credentials=creds)
        except Exception as e:
            print(f"[Error] Headless Drive connection failed: {e}")
            return None

    def download_drive_file(self, file_id, output_path, api_url="", job_id=""):
        try:
            request = self.service.files().get_media(fileId=file_id)
            with io.FileIO(output_path, 'wb') as fh:
                downloader = MediaIoBaseDownload(fh, request, chunksize=1024 * 1024)
                done = False
                last_report = time.time()
                while done is False:
                    status, done = downloader.next_chunk()
                    if status and time.time() - last_report > 2:
                        pct = int(status.progress() * 15) 
                        send_progress(api_url, job_id, pct, "Downloading raw file to server...")
                        last_report = time.time()
            print("[Success] Google Drive file downloaded completely.")
            return True
        except Exception as e:
            print(f"[Error] Failed to download from Drive API: {e}")
            return False

    def get_drive_file_details(self, file_id):
        try:
            file_metadata = self.service.files().get(
                fileId=file_id,
                fields='name, size, videoMediaMetadata',
                supportsAllDrives=True
            ).execute()
            original_name = file_metadata.get('name', 'Unknown_Movie')
            name_without_ext, ext = os.path.splitext(original_name)
            ext = ext.lower()
            valid_video_exts = [".mp4", ".mkv", ".avi", ".mov", ".flv", ".wmv", ".webm", ".m4v"]
            if ext not in valid_video_exts:
                ext = ".mkv"

            size_bytes = int(file_metadata.get('size', 0) or 0)
            if size_bytes > 0:
                size_mb = size_bytes / (1024 * 1024)
                size_str = f"{size_mb / 1024:.2f} GB" if size_mb >= 1024 else f"{size_mb:.2f} MB"
            else:
                size_str = "Unknown"

            video_meta = file_metadata.get('videoMediaMetadata') or {}
            orig_width = int(video_meta.get('width', 0) or 0)
            orig_height = int(video_meta.get('height', 0) or 0)

            return name_without_ext, ext, size_str, orig_width, orig_height
        except Exception as e:
            print(f"[Warning] Could not fetch Drive metadata: {e}")
            return "Unknown_Movie", ".mkv", "Unknown", 0, 0

    def ensure_public_reader(self, file_id):
        if not self.service:
            return
        try:
            self.service.permissions().create(
                fileId=file_id,
                body={'type': 'anyone', 'role': 'reader'},
                supportsAllDrives=True
            ).execute()
        except Exception as e:
            print(f"[Info] Skipped setting public permission: {e}")

    def upload_movie(self, file_path, folder_id, display_name=None):
        if not self.service:
            return None

        file_name = display_name if display_name else os.path.basename(file_path)
        print(f"[Upload] Uploading '{file_name}' to Google Drive...")

        file_metadata = {
            'name': file_name,
            'parents': [folder_id]
        }
        media = MediaFileUpload(file_path, resumable=True)

        try:
            uploaded_file = self.service.files().create(
                body=file_metadata,
                media_body=media,
                fields='id'
            ).execute()
            
            drive_id = uploaded_file.get('id')
            print(f"[Success] Upload complete!")
            
            self.service.permissions().create(
                fileId=drive_id,
                body={'type': 'anyone', 'role': 'reader'}
            ).execute()
            
            return drive_id
        except HttpError as error:
            print(f"[Error] API upload error: {error}")
            return None

def extract_google_drive_id(url):
    if not url:
        return None
    url = url.strip()
    match = re.search(r'drive\.google\.com/(?:file/d/|open\?id=|uc\?(?:[^#]*&)?id=)([a-zA-Z0-9_-]+)', url)
    if match:
        return match.group(1)
    if re.fullmatch(r'[a-zA-Z0-9_-]{25,}', url):
        return url
    return None

def detect_quality_label(orig_width, orig_height, fallback_name=""):
    if orig_width >= 3800 or orig_height >= 2100:
        return "4K"
    if orig_width >= 1900 or orig_height >= 1000:
        return "1080p"
    if orig_width >= 1200 or orig_height >= 700:
        return "720p"
    if orig_width > 0 or orig_height > 0:
        return "480p"

    upper_name = (fallback_name or "").upper()
    if "4K" in upper_name or "2160P" in upper_name:
        return "4K"
    if "1080P" in upper_name:
        return "1080p"
    if "720P" in upper_name:
        return "720p"
    if "480P" in upper_name:
        return "480p"
    return "720p"

def get_url_file_info(url):
    path = urllib.parse.urlparse(url).path
    base_name = os.path.basename(urllib.parse.unquote(path))
    if not base_name: return "Unknown_Movie", ".mp4"
    
    name_without_ext, ext = os.path.splitext(base_name)
    ext = ext.lower()
    
    valid_video_exts = [".mp4", ".mkv", ".avi", ".mov", ".flv", ".wmv", ".webm", ".m4v"]
    if ext not in valid_video_exts:
        ext = ".mp4" 
        
    return name_without_ext, ext

def process_and_upload_movie(video_url, folder_id, client_id, client_secret, refresh_token, custom_name, api_url, job_id):
    send_progress(api_url, job_id, 10, "Initializing MovieNewsBD Engine...")
    
    client_brand_name = "movienewsbd.com"
    drive_manager = HeadlessDriveManager(client_id, client_secret, refresh_token)
    
    drive_file_id = extract_google_drive_id(video_url)
    generated_links_array = []

    if not drive_file_id:
        print("[Error] Valid Google Drive link or File ID is required.")
        return

    print("[System] Google Drive ID detected. Generating links directly without download/upload.")
    send_progress(api_url, job_id, 40, "Fetching Google Drive file info...")
    original_name, file_ext, size_str, orig_width, orig_height = drive_manager.get_drive_file_details(drive_file_id)
    drive_manager.ensure_public_reader(drive_file_id)

    base_movie_name = custom_name.strip() if custom_name else original_name
    q_name = detect_quality_label(orig_width, orig_height, base_movie_name)

    final_display_name = f"{client_brand_name} {base_movie_name} {q_name}".strip()
    final_display_name = re.sub(r'\s+', ' ', final_display_name)

    generated_links_array.append({
        "quality": q_name,
        "driveId": drive_file_id,
        "driveLink": f"https://drive.google.com/file/d/{drive_file_id}/view",
        "fileSize": size_str,
        "movieName": final_display_name
    })

    send_progress(api_url, job_id, 85, "Generating download links via APIs...")
    print("[Success] Direct Drive ID ready for API link generation.")
    print(f"__FINAL_RESULT_ARRAY__={json.dumps(generated_links_array)}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Headless Movie Processor")
    parser.add_argument("--url", required=True)
    parser.add_argument("--folder", required=False, default="")
    parser.add_argument("--refresh_token", required=True)
    parser.add_argument("--client_id", required=True)
    parser.add_argument("--client_secret", required=True)
    parser.add_argument("--custom_name", required=False, default="")
    parser.add_argument("--api_url", required=False, default="") 
    parser.add_argument("--job_id", required=False, default="")
    
    args = parser.parse_args()
    process_and_upload_movie(args.url, args.folder, args.client_id, args.client_secret, args.refresh_token, args.custom_name, args.api_url, args.job_id)