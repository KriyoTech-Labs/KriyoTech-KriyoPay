"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { useDriverTrips } from "@/hooks/driver/useTrip";
import { driverScanTarget } from "@/lib/driver/scan-target";
import type { Html5Qrcode } from "html5-qrcode";

const readerId = "driver-code-reader";

export default function ScanPage() {
  const router = useRouter();
  const { trips, loading } = useDriverTrips();
  const scanner = useRef<Html5Qrcode | null>(null);
  const mounted = useRef(true);
  const busyRef = useRef(false);
  const decoded = useRef(false);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  async function reader() {
    if (scanner.current) return scanner.current;
    const { Html5Qrcode, Html5QrcodeSupportedFormats: Formats } =
      await import("html5-qrcode");
    if (!mounted.current) throw new Error("Scanner closed.");
    scanner.current = new Html5Qrcode(readerId, {
      verbose: false,
      formatsToSupport: [
        Formats.QR_CODE,
        Formats.CODE_128,
        Formats.CODE_39,
        Formats.EAN_13,
        Formats.EAN_8,
        Formats.ITF,
        Formats.UPC_A,
        Formats.UPC_E,
        Formats.DATA_MATRIX,
        Formats.PDF_417,
      ],
    });
    return scanner.current;
  }

  async function stop() {
    const instance = scanner.current;
    if (instance?.isScanning) await instance.stop().catch(() => undefined);
    if (mounted.current) setScanning(false);
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const instance = scanner.current;
      scanner.current = null;
      if (instance?.isScanning) void instance.stop().catch(() => undefined);
    };
  }, []);

  function resolveCode(value: string) {
    setCode(value);
    const target = driverScanTarget(value, trips);
    if (target) router.push(target);
    else
      setError(
        "This code does not identify a unique trip or active stop assigned to you.",
      );
  }

  async function start() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    decoded.current = false;
    try {
      const instance = await reader();
      await instance.start(
        { facingMode: "environment" },
        { fps: 10 },
        (value) => {
          if (decoded.current || !mounted.current) return;
          decoded.current = true;
          void stop().then(() => {
            if (mounted.current) resolveCode(value);
          });
        },
        () => undefined,
      );
      if (mounted.current && !decoded.current) setScanning(true);
      if (!mounted.current && instance.isScanning)
        await instance.stop().catch(() => undefined);
    } catch {
      if (mounted.current)
        setError(
          "Could not open the camera. Check camera permissions or scan an image.",
        );
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function scanFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || busyRef.current) return;
    if (file.size > 10 * 1024 * 1024) {
      setError("Choose an image under 10 MB.");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await stop();
      const instance = await reader();
      const value = await instance.scanFile(file, false);
      if (mounted.current) resolveCode(value);
    } catch {
      if (mounted.current)
        setError("No readable QR code or barcode was found in that image.");
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    resolveCode(code);
  }

  return (
    <div className="driver-p-md driver-space-y-md">
      <h1 className="driver-title">Scan a trip or stop</h1>
      <p className="driver-caption">
        Use the camera or scan a saved image. Trip and stop codes open records
        assigned to you.
      </p>
      <div
        id={readerId}
        style={{ width: "100%", maxWidth: 480, overflow: "hidden" }}
        aria-label="Code reader preview"
      />
      {error && <p role="alert">{error}</p>}
      <div className="driver-flex driver-gap-sm">
        {scanning ? (
          <button
            type="button"
            className="driver-btn driver-btn-secondary"
            onClick={() => void stop()}
          >
            Stop camera
          </button>
        ) : (
          <button
            type="button"
            className="driver-btn driver-btn-primary"
            onClick={() => void start()}
            disabled={busy || loading}
          >
            Start camera
          </button>
        )}
      </div>
      <label className="driver-form-group">
        Scan an image
        <input
          className="driver-input"
          type="file"
          accept="image/*"
          onChange={scanFile}
          disabled={busy || loading}
        />
      </label>
      <form className="driver-space-y-sm" onSubmit={submit}>
        <label className="driver-form-group">
          Enter code manually
          <input
            className="driver-input"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            maxLength={180}
            required
          />
        </label>
        <button
          type="submit"
          className="driver-btn driver-btn-secondary"
          disabled={busy || loading}
        >
          Open assigned record
        </button>
      </form>
    </div>
  );
}
