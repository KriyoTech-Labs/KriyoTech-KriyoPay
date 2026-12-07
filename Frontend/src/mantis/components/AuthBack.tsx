"use client";

import { Button } from "@mui/material";
import { ArrowLeft } from "@mui/icons-material";
import type { ReactNode } from "react";

interface AuthBackProps {
  children?: ReactNode;
  onClick?: () => void;
  href?: string;
  label?: string;
}

export function AuthBack({ children, onClick, href, label }: AuthBackProps) {
  const backLabel = label || children || "Back to sign in";
  
  if (href) {
    return (
      <Button 
        variant="text" 
        fullWidth
        startIcon={<ArrowLeft fontSize="small" />}
        component="a"
        href={href}
        sx={{ mt: 3, justifyContent: "flex-start" }}
      >
        {backLabel}
      </Button>
    );
  }

  return (
    <Button 
      variant="text" 
      fullWidth
      startIcon={<ArrowLeft fontSize="small" />}
      onClick={onClick}
      sx={{ mt: 3, justifyContent: "flex-start" }}
    >
      {backLabel}
    </Button>
  );
}