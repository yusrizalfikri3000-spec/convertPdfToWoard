import os
import re
import shutil
import subprocess
import tempfile
import threading
import uuid
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pdf2docx import Converter

MAX_UPLOAD_BYTES = 50 * 1024 * 1024  # 50 MB
CONVERT_LOCK = threading.Lock()

app = FastAPI(title="MudahSaja Cloud Conversion Engine", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["X-MudahSaja-Engine", "Content-Disposition"],
)


def safe_base_name(raw_name: str, fallback: str = "dokumen") -> str:
    stem = Path(raw_name).stem or fallback
    cleaned = re.sub(r"[^a-zA-Z0-9._ -]", "_", stem).strip()
    return (cleaned[:80] or fallback)


def convert_pdf_to_docx(input_path: Path, output_path: Path) -> None:
    cv = Converter(str(input_path))
    try:
        cv.convert(str(output_path), start=0, end=None)
    finally:
        cv.close()


def convert_with_libreoffice(input_path: Path, out_dir: Path) -> Path:
    cmd = [
        "soffice",
        "--headless",
        "--nologo",
        "--nofirststartwizard",
        "--norestore",
        "--convert-to",
        "pdf",
        "--outdir",
        str(out_dir),
        str(input_path),
    ]
    proc = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=120,
        check=False,
    )
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout).decode("utf-8", errors="ignore").strip()
        raise RuntimeError(f"LibreOffice gagal mengonversi dokumen: {err}")

    pdf_path = out_dir / f"{input_path.stem}.pdf"
    if not pdf_path.exists():
        raise RuntimeError("File PDF hasil konversi LibreOffice tidak ditemukan.")
    return pdf_path


@app.get("/")
@app.get("/api/health")
def health():
    return JSONResponse(
        {
            "ok": True,
            "engine": "cloud-pdf2docx",
            "capabilities": ["pdf-to-word", "word-to-pdf", "excel-to-pdf"],
        }
    )


@app.post("/api/convert")
async def convert_file(
    request: Request,
    mode: str = Query(..., pattern="^(pdf-to-word|word-to-pdf|excel-to-pdf)$"),
    filename: str = Query("dokumen"),
):
    body = await request.body()
    if not body:
        raise HTTPException(status_code=400, detail="File kosong.")
    if len(body) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Ukuran file melebihi batas 50 MB.")

    raw_ext = Path(filename).suffix.lower()
    default_ext = {
        "pdf-to-word": ".pdf",
        "word-to-pdf": ".docx",
        "excel-to-pdf": ".xlsx",
    }[mode]
    in_ext = raw_ext if re.fullmatch(r"\.[a-z0-9]{2,5}", raw_ext) else default_ext
    out_ext = ".docx" if mode == "pdf-to-word" else ".pdf"
    out_mime = (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        if mode == "pdf-to-word"
        else "application/pdf"
    )

    work_dir = Path(tempfile.mkdtemp(prefix=f"mudahsaja-{uuid.uuid4().hex[:8]}-"))
    input_path = work_dir / f"input{in_ext}"
    output_path = work_dir / f"output{out_ext}"

    try:
        input_path.write_bytes(body)

        with CONVERT_LOCK:
            if mode == "pdf-to-word":
                convert_pdf_to_docx(input_path, output_path)
            else:
                generated_pdf = convert_with_libreoffice(input_path, work_dir)
                output_path = generated_pdf

        if not output_path.exists():
            raise RuntimeError("File hasil konversi tidak terbentuk.")

        out_bytes = output_path.read_bytes()
        out_name = f"{safe_base_name(filename)}{out_ext}"
        return Response(
            content=out_bytes,
            media_type=out_mime,
            headers={
                "Content-Disposition": f'attachment; filename="{quote(out_name)}"',
                "X-MudahSaja-Engine": "cloud-pdf2docx",
                "Cache-Control": "no-store",
            },
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)
