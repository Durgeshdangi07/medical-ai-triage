import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import Link from 'next/link'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'AI Medical Triage Platform',
  description: 'AI-assisted screening and triage prototype',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className={`${inter.className} bg-slate-50 min-h-screen flex flex-col`}>
        {/* CRITICAL MEDICAL DISCLAIMER */}
        <div className="bg-red-600 text-white text-sm font-bold text-center py-2 px-4 shadow-md z-50">
          ⚠️ DISCLAIMER: This system is an AI-assisted screening and triage prototype. It is NOT a final medical diagnosis system and must not replace qualified medical professionals or emergency care.
        </div>
        
        {/* Navigation */}
        <nav className="bg-white border-b px-6 py-4 flex justify-between items-center sticky top-0 z-40">
          <div className="font-bold text-xl text-blue-900">MedAI Triage</div>
          <div className="space-x-6 text-sm font-medium text-slate-600">
            <Link href="/" className="hover:text-blue-600">Smart Queue</Link>
            <Link href="/upload" className="hover:text-blue-600">Upload Scan</Link>
            <Link href="/reports" className="hover:text-blue-600">Analytics</Link>
          </div>
        </nav>

        <main className="flex-grow p-6 max-w-7xl mx-auto w-full">
          {children}
        </main>
      </body>
    </html>
  )
}
export default function TriageBadge({ level }: { level: string }) {
  const colors: Record<string, string> = {
    "Emergency": "bg-red-100 text-red-800 border-red-300",
    "Urgent": "bg-orange-100 text-orange-800 border-orange-300",
    "Priority": "bg-yellow-100 text-yellow-800 border-yellow-300",
    "Routine": "bg-green-100 text-green-800 border-green-300",
    "No Abnormality Detected": "bg-slate-100 text-slate-600 border-slate-300"
  };

  const className = colors[level] || colors["Routine"];

  return (
    <span className={`px-3 py-1 rounded-full text-xs font-bold border ${className}`}>
      {level.toUpperCase()}
    </span>
  );
}
export default function RiskMeter({ score }: { score: number }) {
  const getGradient = (s: number) => {
    if (s < 30) return "bg-green-500";
    if (s < 70) return "bg-yellow-500";
    return "bg-red-500";
  };

  return (
    <div className="w-full">
      <div className="flex justify-between text-xs mb-1 font-medium">
        <span>Risk Score</span>
        <span>{score.toFixed(1)} / 100</span>
      </div>
      <div className="w-full bg-gray-200 rounded-full h-2.5">
        <div 
          className={`h-2.5 rounded-full ${getGradient(score)}`} 
          style={{ width: `${score}%` }}
        ></div>
      </div>
    </div>
  );
}
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import TriageBadge from "@/components/TriageBadge";

interface TriageCase {
  id: string;
  patient_id: string;
  triage_level: string;
  primary_finding: string;
  risk_score: number;
  requires_human_review: boolean;
  status: string;
}

export default function SmartTriageDashboard() {
  const [cases, setCases] = useState<TriageCase[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // In production, use standard fetch/axios pointing to your FastAPI URL
    fetch("http://localhost:8000/api/triage-queue")
      .then(res => res.json())
      .then(data => {
        setCases(data);
        setLoading(false);
      })
      .catch(err => console.error(err));
  }, []);

  if (loading) return <div className="p-10 text-center animate-pulse">Loading secure triage queue...</div>;

  return (
    <div className="bg-white rounded-lg shadow border border-slate-200">
      <div className="p-6 border-b border-slate-200">
        <h1 className="text-2xl font-bold text-slate-800">Smart Triage Queue</h1>
        <p className="text-slate-500 text-sm">Prioritized by AI risk assessment and uncertainty flags.</p>
      </div>
      
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 text-slate-600 text-sm border-b">
              <th className="p-4 font-medium">Patient ID</th>
              <th className="p-4 font-medium">Triage Priority</th>
              <th className="p-4 font-medium">Primary Finding</th>
              <th className="p-4 font-medium">Risk Score</th>
              <th className="p-4 font-medium">Flags</th>
              <th className="p-4 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="text-sm divide-y divide-slate-100">
            {cases.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                <td className="p-4 font-mono text-slate-700">{c.patient_id}</td>
                <td className="p-4"><TriageBadge level={c.triage_level} /></td>
                <td className="p-4 font-medium text-slate-800">{c.primary_finding}</td>
                <td className="p-4 text-slate-600">{c.risk_score.toFixed(1)}</td>
                <td className="p-4">
                  {c.requires_human_review && (
                    <span className="bg-purple-100 text-purple-700 text-xs px-2 py-1 rounded font-semibold">
                      Low Confidence / Review Req.
                    </span>
                  )}
                </td>
                <td className="p-4 text-right">
                  <Link 
                    href={`/analysis/${c.id}`}
                    className="text-blue-600 hover:text-blue-800 font-medium"
                  >
                    View Analysis &rarr;
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
"use client";
import { useEffect, useState } from "react";
import TriageBadge from "@/components/TriageBadge";
import RiskMeter from "@/components/RiskMeter";

export default function AnalysisView({ params }: { params: { id: string } }) {
  const [data, setData] = useState<any>(null);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);

  useEffect(() => {
    // Fetch individual scan results
    fetch(`http://localhost:8000/api/results/${params.id}`)
      .then(res => res.json())
      .then(resData => setData(resData));
  }, [params.id]);

  const submitFeedback = (status: 'Confirmed' | 'Rejected') => {
    fetch('http://localhost:8000/api/doctor-feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scan_id: params.id, feedback: status })
    }).then(() => setFeedbackSubmitted(true));
  };

  if (!data) return <div>Loading analysis...</div>;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      
      {/* LEFT COLUMN: Imaging & Explainability */}
      <div className="bg-black rounded-lg overflow-hidden shadow-lg relative flex flex-col">
        <div className="p-4 bg-slate-900 text-slate-300 flex justify-between items-center">
          <span className="font-medium text-sm">Image Viewer</span>
          <button 
            onClick={() => setShowHeatmap(!showHeatmap)}
            className="text-xs bg-slate-700 hover:bg-slate-600 text-white px-3 py-1 rounded"
          >
            Toggle AI Heatmap (Grad-CAM)
          </button>
        </div>
        
        <div className="relative aspect-square w-full bg-black flex items-center justify-center">
          {/* Base X-Ray Image */}
          <img 
            src={`http://localhost:8000/${data.image_url}`} 
            alt="Original X-Ray" 
            className="absolute inset-0 w-full h-full object-contain"
          />
          {/* Overlay Heatmap */}
          {showHeatmap && data.heatmap_url && (
            <img 
              src={`http://localhost:8000/${data.heatmap_url}`} 
              alt="AI Attention Heatmap" 
              className="absolute inset-0 w-full h-full object-contain opacity-50 mix-blend-screen"
            />
          )}
        </div>
        <div className="p-3 bg-slate-900 text-xs text-slate-400">
          * Regions highlighted in red/yellow contributed most strongly to the model's prediction.
        </div>
      </div>

      {/* RIGHT COLUMN: Clinical Metadata & AI Findings */}
      <div className="space-y-6">
        
        {/* Triage Summary Card */}
        <div className="bg-white p-6 rounded-lg shadow border border-slate-200">
          <h2 className="text-lg font-bold mb-4 border-b pb-2">AI Triage Summary</h2>
          <div className="grid grid-cols-2 gap-4 mb-4">
            <div>
              <p className="text-xs text-slate-500 uppercase tracking-wide">Priority</p>
              <div className="mt-1"><TriageBadge level={data.triage_level} /></div>
            </div>
            <div>
              <p className="text-xs text-slate-500 uppercase tracking-wide">Severity Estimate</p>
              <p className="font-semibold text-slate-800">{data.severity_estimate}</p>
            </div>
          </div>
          
          <RiskMeter score={data.risk_score} />

          {data.requires_human_review && (
            <div className="mt-4 bg-yellow-50 border-l-4 border-yellow-400 p-3 text-sm text-yellow-800">
              <strong>High Uncertainty Detected:</strong> AI confidence is low ({data.uncertainty_score}). Human expert review is strictly required before proceeding.
            </div>
          )}
        </div>

        {/* Multi-Disease Findings */}
        <div className="bg-white p-6 rounded-lg shadow border border-slate-200">
          <h2 className="text-lg font-bold mb-4 border-b pb-2">Detected Abnormalities</h2>
          <div className="space-y-3">
            {Object.entries(data.raw_findings).map(([disease, prob]: [string, any]) => (
              <div key={disease}>
                <div className="flex justify-between text-sm mb-1">
                  <span className={prob > 0.5 ? "font-bold text-red-600" : "text-slate-600"}>
                    {disease}
                  </span>
                  <span>{(prob * 100).toFixed(1)}%</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-1.5">
                  <div 
                    className={`h-1.5 rounded-full ${prob > 0.5 ? 'bg-red-500' : 'bg-blue-400'}`}
                    style={{ width: `${prob * 100}%` }}
                  ></div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Human-in-the-loop Doctor Review */}
        <div className="bg-blue-50 p-6 rounded-lg shadow border border-blue-100">
          <h2 className="text-md font-bold text-blue-900 mb-2">Physician Review</h2>
          <p className="text-sm text-blue-700 mb-4">
            Do the AI findings align with your clinical assessment? Your feedback improves the model.
          </p>
          
          {!feedbackSubmitted ? (
            <div className="flex space-x-3">
              <button 
                onClick={() => submitFeedback('Confirmed')}
                className="flex-1 bg-green-600 hover:bg-green-700 text-white py-2 rounded-md font-medium transition"
              >
                Confirm Findings
              </button>
              <button 
                onClick={() => submitFeedback('Rejected')}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2 rounded-md font-medium transition"
              >
                Reject / Modify
              </button>
            </div>
          ) : (
            <div className="text-sm text-green-700 font-bold p-2 bg-green-100 rounded text-center">
              Feedback securely logged. Thank you.
            </div>
          )}
        </div>

      </div>
    </div>
  );
}