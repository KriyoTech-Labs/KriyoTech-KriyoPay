"use client";

import { Component, type ReactNode } from "react";
import styles from "./dashboard.module.css";

export class WidgetBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className={styles.panel} role="alert">
        <p>This widget could not be displayed.</p>
        <button
          className={styles.control}
          type="button"
          onClick={() => this.setState({ failed: false })}
        >
          Retry widget
        </button>
      </section>
    );
  }
}
