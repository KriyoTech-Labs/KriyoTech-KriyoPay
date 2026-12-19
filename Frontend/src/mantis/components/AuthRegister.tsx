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

interface RegisterFormValues {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  confirmPassword: string;
  terms: boolean;
}

const validationSchema = Yup.object().shape({
  firstName: Yup.string().required("First name is required"),
  lastName: Yup.string().required("Last name is required"),
  email: Yup.string()
    .email("Must be a valid email")
    .max(255)
    .required("Email is required"),
  password: Yup.string()
    .required("Password is required")
    .min(8, "Password must be at least 8 characters")
    .matches(/[A-Z]/, "Password must contain at least one uppercase letter")
    .matches(/[a-z]/, "Password must contain at least one lowercase letter")
    .matches(/[0-9]/, "Password must contain at least one number"),
  confirmPassword: Yup.string()
    .required("Please confirm your password")
    .oneOf([Yup.ref("password")], "Passwords must match"),
  terms: Yup.boolean().oneOf(
    [true],
    "You must accept the terms and conditions",
  ),
});

export function AuthRegister() {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const handleClickShowPassword = () => {
    setShowPassword(!showPassword);
  };

  const handleClickShowConfirmPassword = () => {
    setShowConfirmPassword(!showConfirmPassword);
  };

  const handleMouseDownPassword = (
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    event.preventDefault();
  };

  const formik = useFormik<RegisterFormValues>({
    initialValues: {
      firstName: "",
      lastName: "",
      email: "",
      password: "",
      confirmPassword: "",
      terms: false,
    },
    validationSchema,
    onSubmit: (values) => {
      console.log("Register form submitted:", values);
    },
  });

  return (
    <AuthWrapper>
      <AuthCard>
        <Typography variant="h4" sx={{ mb: 1, textAlign: "center" }}>
          Create account
        </Typography>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mb: 3, textAlign: "center" }}
        >
          Fill in the details to create your account
        </Typography>
        <form onSubmit={formik.handleSubmit} noValidate>
          <Grid container spacing={3}>
            <Grid size={12}>
              <Stack sx={{ gap: 1 }}>
                <InputLabel htmlFor="first-name">First Name</InputLabel>
                <OutlinedInput
                  id="first-name"
                  type="text"
                  name="firstName"
                  onBlur={formik.handleBlur}
                  onChange={formik.handleChange}
                  value={formik.values.firstName}
                  placeholder="Enter first name"
                  fullWidth
                  error={Boolean(
                    formik.touched.firstName && formik.errors.firstName,
                  )}
                />
              </Stack>
              {formik.touched.firstName && formik.errors.firstName && (
                <FormHelperText error>{formik.errors.firstName}</FormHelperText>
              )}
            </Grid>
            <Grid size={12}>
              <Stack sx={{ gap: 1 }}>
                <InputLabel htmlFor="last-name">Last Name</InputLabel>
                <OutlinedInput
                  id="last-name"
                  type="text"
                  name="lastName"
                  onBlur={formik.handleBlur}
                  onChange={formik.handleChange}
                  value={formik.values.lastName}
                  placeholder="Enter last name"
                  fullWidth
                  error={Boolean(
                    formik.touched.lastName && formik.errors.lastName,
                  )}
                />
              </Stack>
              {formik.touched.lastName && formik.errors.lastName && (
                <FormHelperText error>{formik.errors.lastName}</FormHelperText>
              )}
            </Grid>
            <Grid size={12}>
              <Stack sx={{ gap: 1 }}>
                <InputLabel htmlFor="email-register">Email Address</InputLabel>
                <OutlinedInput
                  id="email-register"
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
                <FormHelperText error>{formik.errors.email}</FormHelperText>
              )}
            </Grid>
            <Grid size={12}>
              <Stack sx={{ gap: 1 }}>
                <InputLabel htmlFor="password-register">Password</InputLabel>
                <OutlinedInput
                  fullWidth
                  error={Boolean(
                    formik.touched.password && formik.errors.password,
                  )}
                  id="password-register"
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
                <FormHelperText error>{formik.errors.password}</FormHelperText>
              )}
            </Grid>
            <Grid size={12}>
              <Stack sx={{ gap: 1 }}>
                <InputLabel htmlFor="confirm-password">
                  Confirm Password
                </InputLabel>
                <OutlinedInput
                  fullWidth
                  error={Boolean(
                    formik.touched.confirmPassword &&
                    formik.errors.confirmPassword,
                  )}
                  id="confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  name="confirmPassword"
                  onBlur={formik.handleBlur}
                  onChange={formik.handleChange}
                  value={formik.values.confirmPassword}
                  endAdornment={
                    <InputAdornment position="end">
                      <Button
                        aria-label="toggle password visibility"
                        onClick={handleClickShowConfirmPassword}
                        onMouseDown={handleMouseDownPassword}
                        color="secondary"
                        variant="text"
                        size="small"
                      >
                        {showConfirmPassword ? (
                          <VisibilityOff />
                        ) : (
                          <Visibility />
                        )}
                      </Button>
                    </InputAdornment>
                  }
                  placeholder="Confirm password"
                />
              </Stack>
              {formik.touched.confirmPassword &&
                formik.errors.confirmPassword && (
                  <FormHelperText error>
                    {formik.errors.confirmPassword}
                  </FormHelperText>
                )}
            </Grid>

            <Grid sx={{ mt: -1 }} size={12}>
              <FormControlLabel
                control={
                  <Checkbox
                    name="terms"
                    color="primary"
                    size="small"
                    checked={formik.values.terms}
                    onChange={formik.handleChange}
                  />
                }
                label={
                  <Typography variant="body2">
                    I agree to the{" "}
                    <Links
                      variant="body2"
                      component={Link}
                      href="/terms"
                      underline="hover"
                    >
                      Terms & Conditions
                    </Links>{" "}
                    and{" "}
                    <Links
                      variant="body2"
                      component={Link}
                      href="/privacy"
                      underline="hover"
                    >
                      Privacy Policy
                    </Links>
                  </Typography>
                }
              />
            </Grid>
            <Grid size={12}>
              <Button
                fullWidth
                size="large"
                type="submit"
                variant="contained"
                color="primary"
              >
                Sign up
              </Button>
            </Grid>
          </Grid>
        </form>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mt: 3, textAlign: "center" }}
        >
          Already have an account?{" "}
          <Links
            variant="body2"
            component={Link}
            href="/login"
            sx={{ color: "primary.main" }}
          >
            Sign in
          </Links>
        </Typography>
      </AuthCard>
    </AuthWrapper>
  );
}
