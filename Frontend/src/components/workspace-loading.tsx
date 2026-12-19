import Image from "next/image";
import { productName } from "@/lib/product-brand";
import styles from "./workspace-loading.module.css";

export function LoadingTrack() {
  return <span className={styles.track} aria-hidden="true" />;
}

export function WorkspaceLoading({
  message = "Opening your workspace…",
  fullPage = true,
  retry,
}: {
  message?: string;
  fullPage?: boolean;
  retry?: { label: string; onClick: () => void };
}) {
  const Container = fullPage ? "main" : "div";

  return (
    <Container className={fullPage ? styles.screen : styles.inset}>
      <div className={styles.card}>
        <div className={styles.brand}>
          <Image
            src="/kriyotech-monogram-ivory.jpg"
            alt=""
            width={44}
            height={44}
          />
          <span>{productName}</span>
        </div>
        <p className={styles.message} role={retry ? "alert" : "status"}>
          {message}
        </p>
        {retry ? (
          <button
            type="button"
            className={styles.retry}
            onClick={retry.onClick}
          >
            {retry.label}
          </button>
        ) : (
          <LoadingTrack />
        )}
      </div>
    </Container>
  );
}
