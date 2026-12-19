"use client";

import { useState, FormEvent } from "react";
import Link from "next/link";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import Grid from "@mui/material/Grid";
import InputAdornment from "@mui/material/InputAdornment";
import InputLabel from "@mui/material/InputLabel";
import Links from "@mui/material/Link";
import OutlinedInput from "@mui/material/OutlinedInput";
import Typography from "@mui/material/Typography";
import Stack from "@mui/material/Stack";
import { AuthWrapper } from "./AuthWrapper";
import { AuthCard } from "./AuthCard";
import * as Yup from "yup";
import { useFormik } from "formik";
import { Visibility, VisibilityOff } from "@mui/icons-material";

interface LoginFormValues {
  email: string;
  password: string;
  remember: boolean;
}

const validationSchema = Yup.object().shape({
  email: Yup.string()
    .email("Must be a valid email")
    .max(255)
    .required("Email is required"),
  password: Yup.string()
    .required("Password is required")
    .test(
      "no-leading-trailing-whitespace",
      "Password cannot start or end with spaces",
      (value) => value === value.trim(),
    )
    .max(10, "Password must be less than 10 characters"),
});

export function AuthLogin() {
  const [showPassword, setShowPassword] = useState(false);

  const handleClickShowPassword = () => {
    setShowPassword(!showPassword);
  };

  const handleMouseDownPassword = (
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    event.preventDefault();
  };

  const formik = useFormik<LoginFormValues>({
    initialValues: {
      email: "",
      password: "",
      remember: false,
    },
    validationSchema,
    onSubmit: (values) => {
      console.log("Login form submitted:", values);
    },
  });

  return (
    <AuthWrapper>
      <AuthCard>
        <Typography variant="h4" sx={{ mb: 1, textAlign: "center" }}>
          Sign in
        </Typography>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mb: 3, textAlign: "center" }}
        >
          Enter your credentials to access your account
        </Typography>
        <form onSubmit={formik.handleSubmit} noValidate>
          <Grid container spacing={3}>
            <Grid size={12}>
              <Stack sx={{ gap: 1 }}>
                <InputLabel htmlFor="email-login">Email Address</InputLabel>
                <OutlinedInput
                  id="email-login"
                  type="email"
                  name="email"
                  onBlur={formik.handleBlur}
                  onChange={formik.handleChange}
                  value={formik.values.email}
                  placeholder="Enter email address"
                  fullWidth
                  error={Boolean(formik.touched.email && formik.errors.email)}
                />
              </Stack>
              {formik.touched.email && formik.errors.email && (
                <FormHelperText
                  error
                  id="standard-weight-helper-text-email-login"
                >
                  {formik.errors.email}
                </FormHelperText>
              )}
            </Grid>
            <Grid size={12}>
              <Stack sx={{ gap: 1 }}>
                <InputLabel htmlFor="password-login">Password</InputLabel>
                <OutlinedInput
                  fullWidth
                  error={Boolean(
                    formik.touched.password && formik.errors.password,
                  )}
                  id="password-login"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  onBlur={formik.handleBlur}
                  onChange={formik.handleChange}
                  value={formik.values.password}
                  endAdornment={
                    <InputAdornment position="end">
                      <Button
                        aria-label="toggle password visibility"
                        onClick={handleClickShowPassword}
                        onMouseDown={handleMouseDownPassword}
                        color="secondary"
                        variant="text"
                        size="small"
                      >
                        {showPassword ? <VisibilityOff /> : <Visibility />}
                      </Button>
                    </InputAdornment>
                  }
                  placeholder="Enter password"
                />
              </Stack>
              {formik.touched.password && formik.errors.password && (
                <FormHelperText
                  error
                  id="standard-weight-helper-text-password-login"
                >
                  {formik.errors.password}
                </FormHelperText>
              )}
            </Grid>

            <Grid sx={{ mt: -1 }} size={12}>
              <Stack
                direction="row"
                sx={{
                  gap: 2,
                  justifyContent: "space-between",
                  alignItems: "baseline",
                }}
              >
                <FormControlLabel
                  control={
                    <Checkbox
                      name="remember"
                      color="primary"
                      size="small"
                      checked={formik.values.remember}
                      onChange={formik.handleChange}
                    />
                  }
                  label={<Typography variant="body2">Remember me</Typography>}
                />

                <Links
                  variant="body2"
                  component={Link}
                  href="/forgot-password"
                  sx={{ color: "text.primary" }}
                  underline="none"
                >
                  Forgot Password?
                </Links>
              </Stack>
            </Grid>
            <Grid size={12}>
              <Button
                fullWidth
                size="large"
                type="submit"
                variant="contained"
                color="primary"
              >
                Sign in
              </Button>
            </Grid>
          </Grid>
        </form>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mt: 3, textAlign: "center" }}
        >
          Don&apos;t have an account?{" "}
          <Links
            variant="body2"
            component={Link}
            href="/signup"
            sx={{ color: "primary.main" }}
          >
            Sign up
          </Links>
        </Typography>
      </AuthCard>
    </AuthWrapper>
  );
}
