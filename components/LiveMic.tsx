"use client";
import { useEffect, useRef, useState } from "react";

export default function LiveMic() {
  const [isLive, setIsLive] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  // Sensitivity: lower means it opens for quieter sounds, higher means more aggressive gating
  const [gateThreshold, setGateThreshold] = useState(-50); 

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    const getDevices = async () => {
      try {
        await navigator.mediaDevices.getUserMedia({ audio: true });
        const allDevices = await navigator.mediaDevices.enumerateDevices();
        setDevices(allDevices.filter(d => d.kind === "audioinput"));
      } catch (e) { console.error("Permission denied"); }
    };
    getDevices();
    return () => cancelAnimationFrame(animationFrameRef.current!);
  }, []);

  const toggleMic = async () => {
    if (isLive) {
      audioCtxRef.current?.close();
      streamRef.current?.getTracks().forEach(track => track.stop());
      cancelAnimationFrame(animationFrameRef.current!);
      setIsLive(false);
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { deviceId: selectedDeviceId ? { exact: selectedDeviceId } : undefined }
        });

        const audioCtx = new AudioContext({ latencyHint: "interactive" });
        const source = audioCtx.createMediaStreamSource(stream);
        
        // 1. Setup Analyser to check volume
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Float32Array(bufferLength);

        // 2. Setup Gain Node (The Gate)
        const gateGain = audioCtx.createGain();
        gateGain.gain.value = 0; // Start muted

        // 3. Routing: Source -> Analyser -> Gate -> Speaker
        source.connect(analyser);
        source.connect(gateGain);
        gateGain.connect(audioCtx.destination);

        // 4. Gate Logic Loop
        const checkVolume = () => {
          analyser.getFloatTimeDomainData(dataArray);
          let sumSquares = 0.0;
          for (const amplitude of dataArray) { sumSquares += amplitude * amplitude; }
          
          // Calculate volume in Decibels
          const rms = Math.sqrt(sumSquares / dataArray.length);
          const db = 20 * Math.log10(rms);

          // Apply Gate: Smooth transition to avoid clicking
          const now = audioCtx.currentTime;
          if (db > gateThreshold) {
            gateGain.gain.setTargetAtTime(1, now, 0.01); // Open fast
          } else {
            gateGain.gain.setTargetAtTime(0, now, 0.05); // Close slightly slower
          }

          animationFrameRef.current = requestAnimationFrame(checkVolume);
        };

        checkVolume();
        audioCtxRef.current = audioCtx;
        streamRef.current = stream;
        setIsLive(true);
      } catch (err) { console.error(err); }
    }
  };

  return (
    <div className="flex flex-col items-center gap-6 p-10 bg-slate-900 rounded-2xl text-white">
      <h2 className="text-2xl font-bold">Wireless Bridge + Gate</h2>
      
      <div className="flex flex-col w-full gap-2">
        <label className="text-xs text-slate-400">Select Input</label>
        <select 
          className="bg-slate-800 p-2 rounded border border-slate-700 w-full"
          onChange={(e) => setSelectedDeviceId(e.target.value)}
          value={selectedDeviceId}
        >
          {devices.map((device) => (
            <option key={device.deviceId} value={device.deviceId}>{device.label}</option>
          ))}
        </select>
      </div>

      <div className="flex flex-col w-full gap-2">
        <label className="text-xs text-slate-400 text-center">
          Gate Threshold: {gateThreshold}dB 
          <span className="block italic">(Lower = More Sensitive)</span>
        </label>
        <input 
          type="range" min="-100" max="-20" step="1" 
          value={gateThreshold} 
          onChange={(e) => setGateThreshold(parseInt(e.target.value))}
          className="w-full"
        />
      </div>

      <button
        onClick={toggleMic}
        className={`px-8 py-4 rounded-full font-bold transition-all ${
          isLive ? "bg-red-500 animate-pulse" : "bg-blue-600 hover:bg-blue-500"
        }`}
      >
        {isLive ? "STOP BROADCAST" : "START LIVE MIC"}
      </button>
    </div>
  );
}