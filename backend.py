import os
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    PROJECT_NAME: str = "AI-Powered Medical Triage API"
    VERSION: str = "1.0.0"
    
    # Database
    DATABASE_URL: str = os.getenv("DATABASE_URL", "postgresql://user:password@localhost/triage_db")
    
    # Redis / Celery
    CELERY_BROKER_URL: str = os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/0")
    CELERY_RESULT_BACKEND: str = os.getenv("CELERY_RESULT_BACKEND", "redis://localhost:6379/0")
    
    # Storage
    UPLOAD_DIR: str = "storage/uploads"
    HEATMAP_DIR: str = "storage/heatmaps"
    
    class Config:
        env_file = ".env"

settings = Settings()

# Ensure directories exist
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
os.makedirs(settings.HEATMAP_DIR, exist_ok=True)
from sqlalchemy import Column, String, Float, Boolean, JSON, DateTime, Integer
from sqlalchemy.ext.declarative import declarative_base
from datetime import datetime
import uuid

Base = declarative_base()

class ScanRecord(Base):
    __tablename__ = "scan_records"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(String, index=True) # Dummy ID for MVP
    upload_time = Column(DateTime, default=datetime.utcnow)
    
    # File Paths
    image_path = Column(String)
    heatmap_path = Column(String, nullable=True)
    
    # Processing Status
    status = Column(String, default="PROCESSING") # PROCESSING, COMPLETED, FAILED, REJECTED
    
    # Triage Metadata (Populated by ML worker)
    triage_level = Column(String, nullable=True, index=True) # Emergency, Urgent, Priority, Routine
    risk_score = Column(Float, nullable=True)
    primary_finding = Column(String, nullable=True)
    severity_estimate = Column(String, nullable=True)
    uncertainty_score = Column(Float, nullable=True)
    requires_human_review = Column(Boolean, default=False)
    
    # Full JSON results
    raw_findings = Column(JSON, nullable=True)
    quality_report = Column(JSON, nullable=True)
    
    # Human-in-the-loop
    doctor_reviewed = Column(Boolean, default=False)
    doctor_feedback = Column(String, nullable=True)
    from pydantic import BaseModel
from typing import Dict, Optional, Any
from datetime import datetime

class ScanResponse(BaseModel):
    id: str
    status: str
    message: str = "Scan received and is processing."

class TriageResultResponse(BaseModel):
    id: str
    patient_id: str
    status: str
    triage_level: Optional[str]
    risk_score: Optional[float]
    primary_finding: Optional[str]
    severity_estimate: Optional[str]
    uncertainty_score: Optional[float]
    requires_human_review: bool
    raw_findings: Optional[Dict[str, float]]
    quality_report: Optional[Dict[str, Any]]
    
    class Config:
        orm_mode = True
    from celery import Celery
from backend.config import settings
from backend.database import SessionLocal
from backend.models import ScanRecord
from ml.inference.predictor import MedicalTriagePredictor
from ml.config import MLConfig
import os

celery_app = Celery(
    "triage_worker",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND
)

# Initialize model once when worker starts
predictor = MedicalTriagePredictor(model_path="models/densenet121_triage.pth")

@celery_app.task(name="process_medical_image")
def process_medical_image(scan_id: str):
    db = SessionLocal()
    scan = db.query(ScanRecord).filter(ScanRecord.id == scan_id).first()
    
    if not scan:
        return
        
    try:
        # Run ML Pipeline (From Part 1)
        result = predictor.predict(scan.image_path)
        
        if result["status"] == "REJECTED":
            scan.status = "REJECTED"
            scan.quality_report = result["quality_details"]
        else:
            scan.status = "COMPLETED"
            scan.quality_report = result["quality"]
            scan.raw_findings = result["findings"]
            
            # Triage Info
            triage = result["triage"]
            scan.triage_level = triage["triage_level"]
            scan.risk_score = triage["risk_score"]
            scan.primary_finding = triage["primary_finding"]
            scan.severity_estimate = triage["severity_estimate"]
            scan.requires_human_review = triage["requires_human_review"]
            scan.uncertainty_score = result["uncertainty_score"]
            
            # Generate Explainability Heatmap (Simplified path storage)
            # In production, call GradCAM and save to settings.HEATMAP_DIR
            scan.heatmap_path = f"{settings.HEATMAP_DIR}/{scan_id}_heatmap.png"
            
        db.commit()
    except Exception as e:
        scan.status = "FAILED"
        scan.raw_findings = {"error": str(e)}
        db.commit()
    finally:
        db.close()
         from fastapi import APIRouter, UploadFile, File, Depends, Form
from sqlalchemy.orm import Session
from backend.database import get_db
from backend.models import ScanRecord
from backend.schemas import ScanResponse
from backend.config import settings
from backend.worker import process_medical_image
import os
import shutil

router = APIRouter()

@router.post("/api/upload", response_model=ScanResponse)
async def upload_scan(
    file: UploadFile = File(...),
    patient_id: str = Form(...),
    db: Session = Depends(get_db)
):
    # Create DB Record
    db_scan = ScanRecord(patient_id=patient_id)
    db.add(db_scan)
    db.commit()
    db.refresh(db_scan)
    
    # Save File
    file_extension = os.path.splitext(file.filename)[1]
    file_path = os.path.join(settings.UPLOAD_DIR, f"{db_scan.id}{file_extension}")
    
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
        
    db_scan.image_path = file_path
    db.commit()
    
    # Send to Celery Queue for async processing
    process_medical_image.delay(db_scan.id)
    
    return ScanResponse(id=db_scan.id, status="PROCESSING")
  from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import desc
from typing import List
from backend.database import get_db
from backend.models import ScanRecord
from backend.schemas import TriageResultResponse

router = APIRouter()

@router.get("/api/triage-queue", response_model=List[TriageResultResponse])
def get_triage_queue(db: Session = Depends(get_db)):
    """
    Returns the triage queue sorted by risk_score and requiring human review.
    """
    records = db.query(ScanRecord).filter(
        ScanRecord.status == "COMPLETED"
    ).order_by(
        desc(ScanRecord.risk_score),
        desc(ScanRecord.requires_human_review)
    ).limit(50).all()
    
    return records
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from backend.database import engine, Base
from backend.routers import upload, triage, results

# Create tables
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="AI-Powered Cloud-Native Medical Imaging Platform",
    description="Early Disease Triage API",
    version="1.0.0"
)

# CORS setup for Frontend access
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # Configure for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include Routers
app.include_router(upload.router, tags=["Upload"])
app.include_router(triage.router, tags=["Triage Dashboard"])
# app.include_router(results.router, tags=["Results"]) # Assumes results.py is similar to triage.py

@app.get("/health")
def health_check():
    return {"status": "healthy"}