"use client";

import { useEffect, useRef, useState } from "react";
import { financialDate } from "@/lib/finance";
import type { AnalyticsData } from "./types";
import styles from "./dashboard.module.css";

const levels = ["#edf3ee", "#c9e6d2", "#90c6a2", "#488c61", "#17643e"];
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function ActivityCalendar({
  data,
  drill,
}: {
  data: NonNullable<AnalyticsData["calendar"]>;
  drill: (date: string) => void;
}) {
  const max = Math.max(0, ...data.days.map((day) => day.count));
  const firstDay = new Date(`${data.days[0]?.date}T00:00:00Z`);
  const offset = (firstDay.getUTCDay() + 6) % 7;
  const [selected, setSelected] = useState(
    data.days
      .slice()
      .reverse()
      .find((day) => day.count > 0)?.date || data.days[0]?.date,
  );
  const scroll = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scroll.current) scroll.current.scrollLeft = scroll.current.scrollWidth;
  }, [data.days.length]);

  const selection = data.days.find((day) => day.date === selected);
  return (
    <section className={styles.panel}>
      <header className={styles.panelHeader}>
        <div>
          <h2>{data.title}</h2>
          <p>Daily record counts across the current reporting period</p>
        </div>
      </header>
      {!max ? (
        <div className={styles.empty}>No recorded activity in this period.</div>
      ) : (
        <>
          <div
            className={styles.calendarWrap}
            ref={scroll}
            role="region"
            aria-label="Daily activity calendar"
            tabIndex={0}
          >
            <div className={styles.calendarLabels} aria-hidden="true">
              {weekdays.map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>
            <div className={styles.calendarGrid}>
              {Array.from({ length: offset }, (_, index) => (
                <span key={index} aria-hidden="true" />
              ))}
              {data.days.map((day) => (
                <button
                  key={day.date}
                  type="button"
                  aria-pressed={selected === day.date}
                  aria-label={`${financialDate(day.date)}: ${day.count} records`}
                  title={`${financialDate(day.date)} · ${day.count} records`}
                  style={{
                    background:
                      levels[
                        day.count > 0 ? Math.ceil((day.count * 4) / max) : 0
                      ],
                  }}
                  onClick={() => setSelected(day.date)}
                />
              ))}
            </div>
          </div>
          <div className={styles.calendarLegend}>
            <span>0</span>
            {levels.map((level) => (
              <i key={level} style={{ background: level }} />
            ))}
            <span>{max}</span>
          </div>
          {selection && (
            <div className={styles.selection}>
              <span>
                {financialDate(selection.date)} · {selection.count} records
              </span>
              <button
                type="button"
                className={styles.link}
                onClick={() => drill(selection.date)}
              >
                Report for this day
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
