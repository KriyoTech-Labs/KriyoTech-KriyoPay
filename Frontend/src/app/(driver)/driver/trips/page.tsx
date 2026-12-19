/**
 * Driver Trips List Page
 */

"use client";

import { useDriverTrips } from "@/hooks/driver/useTrip";
import { usePendingActions } from "@/hooks/driver/useOfflineStatus";
import Link from "next/link";

export default function TripsPage() {
  const {
    trips,
    activeTrip,
    draftTrips,
    completedTrips,
    loading,
    error,
    refresh,
    isOnline,
  } = useDriverTrips();
  const { pendingCount, failedCount } = usePendingActions();

  if (loading) {
    return (
      <div className="driver-p-md">
        <div className="driver-skeleton driver-h-8 driver-w-48 driver-mb-md" />
        <div className="driver-skeleton driver-h-8 driver-w-48 driver-mb-md" />
        <div className="driver-skeleton driver-h-8 driver-w-48 driver-mb-md" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="driver-p-md driver-text-center">
        <div className="driver-empty-state">
          <svg
            className="driver-empty-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <p className="driver-empty-title">Failed to load trips</p>
          <p className="driver-empty-description">{error}</p>
          <button
            onClick={refresh}
            className="driver-btn driver-btn-primary driver-mt-md"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const allTrips = [
    ...(activeTrip ? [activeTrip] : []),
    ...draftTrips,
    ...completedTrips,
  ];

  if (allTrips.length === 0) {
    return (
      <div className="driver-p-md">
        <div className="driver-empty-state">
          <svg
            className="driver-empty-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="M12 2v20M17 5H7" />
            <circle cx="12" cy="17" r="3" />
            <circle cx="12" cy="7" r="3" />
          </svg>
          <p className="driver-empty-title">No trips assigned</p>
          <p className="driver-empty-description">
            You don&apos;t have any trips assigned yet. Check back later or
            contact your dispatcher.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="driver-p-md">
      {/* Header */}
      <div className="driver-flex driver-items-center driver-justify-between driver-mb-md">
        <div>
          <h1 className="driver-title">My Trips</h1>
          <p className="driver-subtitle">
            {activeTrip ? "1 active" : "No active trip"} • {draftTrips.length}{" "}
            upcoming • {completedTrips.length} completed
          </p>
        </div>
        <button
          onClick={refresh}
          className="driver-btn driver-btn-secondary"
          disabled={!isOnline}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M23 4v6h-6" />
            <path d="M1 20v-6h6" />
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
          </svg>
        </button>
      </div>

      {/* Status Banner */}
      {!isOnline && (
        <div
          className="driver-card driver-mb-md"
          style={{ borderColor: "#854708", background: "#FFF1D8" }}
        >
          <div className="driver-flex driver-items-center driver-gap-sm">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#854708"
              strokeWidth="2"
            >
              <line x1="1" y1="1" x2="23" y2="23" />
              <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55" />
              <path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39" />
              <line x1="12" y1="20" x2="12.01" y2="20" />
            </svg>
            <span className="driver-body" style={{ color: "#854708" }}>
              You&apos;re offline. Actions will sync when connection is
              restored.
            </span>
          </div>
        </div>
      )}

      {/* Pending Actions Indicator */}
      {(pendingCount > 0 || failedCount > 0) && (
        <div
          className="driver-card driver-mb-md"
          style={{ borderColor: "#854708" }}
        >
          <div className="driver-flex driver-items-center driver-justify-between">
            <span className="driver-body" style={{ color: "#854708" }}>
              {pendingCount > 0 && <span>{pendingCount} pending sync</span>}
              {failedCount > 0 && (
                <span style={{ marginLeft: "8px" }}>{failedCount} failed</span>
              )}
            </span>
          </div>
        </div>
      )}

      {/* Active Trip - Prominent */}
      {activeTrip && (
        <Link href={`/driver/trips/${activeTrip.id}`} className="driver-mb-md">
          <div
            className="trip-card"
            style={{
              borderColor: "#16734A",
              boxShadow: "0 4px 12px rgba(22, 115, 74, 0.15)",
            }}
          >
            <div className="driver-card-body driver-p-md">
              <div className="trip-card-header">
                <div>
                  <span className="trip-number">{activeTrip.tripNumber}</span>
                  <span
                    className="trip-status trip-status--in-progress"
                    style={{ marginLeft: "8px" }}
                  >
                    IN PROGRESS
                  </span>
                </div>
              </div>
              <div className="trip-route">
                <span className="trip-route-point">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                </span>
                <span>{activeTrip.origin}</span>
                <span className="trip-route-separator" />
                <span>{activeTrip.destination}</span>
              </div>
              <div className="driver-flex driver-items-center driver-justify-between driver-mt-md">
                <span className="driver-caption">
                  Vehicle: {activeTrip.vehicle.registrationNumber}
                </span>
                <button className="driver-btn driver-btn-primary driver-btn-full">
                  Continue Trip
                </button>
              </div>
            </div>
          </div>
        </Link>
      )}

      {/* Upcoming Trips */}
      {draftTrips.length > 0 && (
        <section className="driver-mb-md">
          <h2
            className="driver-title"
            style={{ fontSize: "1.125rem", marginBottom: "12px" }}
          >
            Upcoming Trips
          </h2>
          <div className="driver-list">
            {draftTrips.map((trip) => (
              <Link
                key={trip.id}
                href={`/driver/trips/${trip.id}`}
                className="driver-list-item"
              >
                <div
                  className="driver-flex driver-flex-col driver-items-center"
                  style={{ width: "48px" }}
                >
                  <span className="stop-sequence">{trip.stops.length}</span>
                </div>
                <div className="driver-list-item-content">
                  <div className="driver-flex driver-items-center driver-justify-between">
                    <span className="driver-list-item-title">
                      {trip.tripNumber}
                    </span>
                    <span className="trip-status trip-status--draft">
                      UPCOMING
                    </span>
                  </div>
                  <div className="trip-route" style={{ marginTop: "4px" }}>
                    <span>{trip.origin}</span>
                    <span className="trip-route-separator" />
                    <span>{trip.destination}</span>
                  </div>
                </div>
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Completed Trips */}
      {completedTrips.length > 0 && (
        <section>
          <h2
            className="driver-title"
            style={{ fontSize: "1.125rem", marginBottom: "12px" }}
          >
            Completed Trips
          </h2>
          <div className="driver-list">
            {completedTrips.slice(0, 5).map((trip) => (
              <Link
                key={trip.id}
                href={`/driver/trips/${trip.id}`}
                className="driver-list-item"
              >
                <div
                  className="driver-flex driver-flex-col driver-items-center"
                  style={{ width: "48px" }}
                >
                  <span
                    className="stop-sequence"
                    style={{ background: "#17633D" }}
                  >
                    {trip.stops.length}
                  </span>
                </div>
                <div className="driver-list-item-content">
                  <div className="driver-flex driver-items-center driver-justify-between">
                    <span className="driver-list-item-title">
                      {trip.tripNumber}
                    </span>
                    <span className="trip-status trip-status--completed">
                      COMPLETED
                    </span>
                  </div>
                  <div className="driver-caption">
                    {trip.origin} → {trip.destination}
                  </div>
                </div>
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </Link>
            ))}
            {completedTrips.length > 5 && (
              <Link
                href="/driver/trips/history"
                className="driver-list-item driver-text-center driver-text-center"
              >
                <span className="driver-body" style={{ color: "#16734A" }}>
                  View all {completedTrips.length} completed trips
                </span>
              </Link>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
