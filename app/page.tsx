"use client";
import { useState, useRef, useCallback, useEffect } from "react";

export default function SerialControl() {
  const [port, setPort] = useState<SerialPort | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [ledState, setLedState] = useState<"on" | "off" | null>(null);
  const [brightness, setBrightness] = useState(0);
  const [receivedData, setReceivedData] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);

  const brightnessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const readableStreamClosedRef = useRef<Promise<void> | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  // Auto-scroll log to bottom
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [receivedData]);

  // Start reading data from Arduino
  const startReading = useCallback(async (serialPort: SerialPort) => {
    if (!serialPort.readable) return;

    setIsReading(true);
    const decoder = new TextDecoderStream();
    readableStreamClosedRef.current = serialPort.readable.pipeTo(
      decoder.writable as WritableStream<Uint8Array>
    );
    const reader = decoder.readable.getReader();
    readerRef.current = reader as unknown as ReadableStreamDefaultReader<Uint8Array>;

    let buffer = "";
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          buffer += value;
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed) {
              const timestamp = new Date().toLocaleTimeString("id-ID");
              setReceivedData((prev) => {
                const next = [...prev, `[${timestamp}] ${trimmed}`];
                return next.length > 100 ? next.slice(-100) : next;
              });
            }
          }
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name !== "AbortError") {
        console.error("Read error:", err);
      }
    } finally {
      reader.releaseLock();
      setIsReading(false);
    }
  }, []);

  // Connect to serial port
  const connectSerial = async () => {
    setError(null);
    try {
      const selectedPort = await navigator.serial.requestPort();
      await selectedPort.open({ baudRate: 9600 });
      setPort(selectedPort);
      setIsConnected(true);
      startReading(selectedPort);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Gagal terhubung ke port serial";
      setError(message);
      console.error("Connection error:", err);
    }
  };

  // Disconnect from serial port
  const disconnectSerial = async () => {
    setError(null);
    try {
      if (readerRef.current) {
        await readerRef.current.cancel();
        readerRef.current = null;
      }
      if (readableStreamClosedRef.current) {
        await readableStreamClosedRef.current.catch(() => { });
        readableStreamClosedRef.current = null;
      }
      if (port) {
        await port.close();
      }
      setPort(null);
      setIsConnected(false);
      setLedState(null);
      setBrightness(0);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Gagal disconnect";
      setError(message);
      console.error("Disconnect error:", err);
    }
  };

  // Send data to Arduino
  const sendData = async (value: string) => {
    setError(null);
    if (port && port.writable) {
      try {
        const writer = port.writable.getWriter();
        const data = new TextEncoder().encode(value);
        await writer.write(data);
        writer.releaseLock();
        setLedState(value === "1" ? "on" : "off");
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Gagal mengirim data";
        setError(message);
        console.error("Send error:", err);
      }
    }
  };

  // Send brightness (PWM) to Arduino — format: "P<0-255>\n"
  const sendBrightness = async (value: number) => {
    setBrightness(value);
    // Debounce: hanya kirim setelah user berhenti geser 50ms
    if (brightnessTimerRef.current) clearTimeout(brightnessTimerRef.current);
    brightnessTimerRef.current = setTimeout(async () => {
      setError(null);
      if (port && port.writable) {
        try {
          const writer = port.writable.getWriter();
          const data = new TextEncoder().encode(`P${value}\n`);
          await writer.write(data);
          writer.releaseLock();
          if (value > 0) {
            setLedState("on");
          } else {
            setLedState("off");
          }
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "Gagal mengirim brightness";
          setError(message);
          console.error("Brightness send error:", err);
        }
      }
    }, 50);
  };

  // Clear log
  const clearLog = () => setReceivedData([]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 via-gray-900 to-slate-800 p-4">
      <div className="w-full max-w-lg">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-white tracking-tight">
            ⚡ Komdat Serial
          </h1>
          <p className="text-slate-400 mt-1 text-sm">
            Next.js + Web Serial API — Kontrol Arduino
          </p>
        </div>

        {/* Main Card */}
        <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-6 shadow-2xl space-y-6">
          {/* Status Indicator */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div
                className={`w-3 h-3 rounded-full ${isConnected
                  ? "bg-emerald-400 shadow-lg shadow-emerald-400/50 animate-pulse"
                  : "bg-slate-600"
                  }`}
              />
              <span className="text-sm font-medium text-slate-300">
                {isConnected ? "Terhubung" : "Tidak terhubung"}
              </span>
            </div>

            {/* Connect / Disconnect Button */}
            {!isConnected ? (
              <button
                onClick={connectSerial}
                className="bg-blue-600 hover:bg-blue-500 active:scale-95 text-white text-sm px-5 py-2 rounded-lg font-semibold transition-all duration-150 cursor-pointer shadow-lg shadow-blue-600/25"
              >
                Connect
              </button>
            ) : (
              <button
                onClick={disconnectSerial}
                className="bg-slate-700 hover:bg-slate-600 active:scale-95 text-slate-300 text-sm px-5 py-2 rounded-lg font-semibold transition-all duration-150 cursor-pointer"
              >
                Disconnect
              </button>
            )}
          </div>

          {/* Error Message */}
          {error && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-lg px-4 py-3 text-red-400 text-sm">
              ⚠️ {error}
            </div>
          )}

          {/* LED Control Buttons */}
          <div className="grid grid-cols-2 gap-4">
            <button
              onClick={() => sendData("1")}
              disabled={!isConnected}
              className={`relative p-6 rounded-xl font-bold text-lg transition-all duration-200 cursor-pointer disabled:cursor-not-allowed disabled:opacity-30 ${ledState === "on"
                ? "bg-emerald-500 text-white shadow-lg shadow-emerald-500/40 scale-[1.02]"
                : "bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 active:scale-95"
                }`}
            >
              {ledState === "on" && (
                <span className="absolute top-2 right-3 text-xs opacity-70">
                  ● ACTIVE
                </span>
              )}
              💡 ON
            </button>

            <button
              onClick={() => sendData("0")}
              disabled={!isConnected}
              className={`relative p-6 rounded-xl font-bold text-lg transition-all duration-200 cursor-pointer disabled:cursor-not-allowed disabled:opacity-30 ${ledState === "off"
                ? "bg-red-500 text-white shadow-lg shadow-red-500/40 scale-[1.02]"
                : "bg-red-500/15 text-red-400 hover:bg-red-500/25 active:scale-95"
                }`}
            >
              {ledState === "off" && (
                <span className="absolute top-2 right-3 text-xs opacity-70">
                  ● ACTIVE
                </span>
              )}
              🔴 OFF
            </button>
          </div>

          {/* Brightness Slider (Potensio) */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">
                🎚️ Brightness (PWM)
              </h3>
              <span className="text-sm font-mono font-bold text-amber-400">
                {brightness}
                <span className="text-slate-500 font-normal ml-1 text-xs">
                  / 255 ({Math.round((brightness / 255) * 100)}%)
                </span>
              </span>
            </div>

            {/* Brightness Bar Visual */}
            <div className="relative h-3 bg-black/40 rounded-full overflow-hidden mb-3 border border-white/5">
              <div
                className="absolute inset-y-0 left-0 rounded-full transition-all duration-150"
                style={{
                  width: `${(brightness / 255) * 100}%`,
                  background: brightness > 0
                    ? `linear-gradient(90deg, #78350f, #f59e0b ${Math.min(100, (brightness / 255) * 120)}%)`
                    : "transparent",
                  boxShadow: brightness > 0 ? `0 0 ${Math.round(brightness / 15)}px #f59e0b80` : "none",
                }}
              />
            </div>

            {/* Slider Input */}
            <input
              type="range"
              min={0}
              max={255}
              value={brightness}
              disabled={!isConnected}
              onChange={(e) => sendBrightness(Number(e.target.value))}
              className="w-full h-2 rounded-full appearance-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-30
                bg-slate-700
                accent-amber-500
                [&::-webkit-slider-thumb]:appearance-none
                [&::-webkit-slider-thumb]:w-5
                [&::-webkit-slider-thumb]:h-5
                [&::-webkit-slider-thumb]:rounded-full
                [&::-webkit-slider-thumb]:bg-amber-400
                [&::-webkit-slider-thumb]:shadow-lg
                [&::-webkit-slider-thumb]:shadow-amber-400/40
                [&::-webkit-slider-thumb]:cursor-pointer
                [&::-webkit-slider-thumb]:transition-transform
                [&::-webkit-slider-thumb]:hover:scale-125
                [&::-moz-range-thumb]:w-5
                [&::-moz-range-thumb]:h-5
                [&::-moz-range-thumb]:rounded-full
                [&::-moz-range-thumb]:bg-amber-400
                [&::-moz-range-thumb]:border-0
                [&::-moz-range-thumb]:shadow-lg
                [&::-moz-range-thumb]:shadow-amber-400/40
                [&::-moz-range-thumb]:cursor-pointer
              "
            />

            {/* Quick Preset Buttons */}
            <div className="flex gap-2 mt-3">
              {[0, 64, 128, 192, 255].map((val) => (
                <button
                  key={val}
                  disabled={!isConnected}
                  onClick={() => sendBrightness(val)}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-30 ${brightness === val
                    ? "bg-amber-500 text-black shadow-md shadow-amber-500/30"
                    : "bg-white/5 text-slate-400 hover:bg-white/10"
                    }`}
                >
                  {val === 0 ? "OFF" : val === 255 ? "MAX" : `${Math.round((val / 255) * 100)}%`}
                </button>
              ))}
            </div>
          </div>

          {/* Serial Monitor */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">
                📡 Serial Monitor
              </h3>
              {receivedData.length > 0 && (
                <button
                  onClick={clearLog}
                  className="text-xs text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="bg-black/40 border border-white/5 rounded-lg p-3 h-48 overflow-y-auto font-mono text-xs">
              {receivedData.length === 0 ? (
                <p className="text-slate-600 italic">
                  {isConnected
                    ? isReading
                      ? "Menunggu data dari Arduino..."
                      : "Reader tidak aktif"
                    : "Hubungkan port serial untuk mulai"}
                </p>
              ) : (
                receivedData.map((line, i) => (
                  <div key={i} className="text-emerald-300/80 leading-relaxed">
                    {line}
                  </div>
                ))
              )}
              <div ref={logEndRef} />
            </div>
          </div>
        </div>

        {/* Footer */}
        <p className="text-center text-slate-600 text-xs mt-6">
          Baud Rate: 9600 · Komunikasi Data
        </p>
      </div>
    </div>
  );
}