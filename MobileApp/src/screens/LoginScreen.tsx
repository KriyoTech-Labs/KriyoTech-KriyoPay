import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import { useAuth, type MobileMfaChallenge } from "../hooks/useAuth";
import { useTheme } from "../providers/ThemeProvider";
import { Ionicons } from "@expo/vector-icons";

export function LoginScreen() {
  const { theme } = useTheme();
  const { login, isLoading, finishLogin, startMfaSetup, verifyMfa } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [challenge, setChallenge] = useState<MobileMfaChallenge>();
  const [setup, setSetup] = useState<{ pending: string; secret: string }>();
  const [proof, setProof] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [verified, setVerified] =
    useState<Awaited<ReturnType<typeof verifyMfa>>>();
  const textColor = theme === "dark" ? "#fff" : "#000";

  const handleLogin = async () => {
    if (!email || !password) {
      Alert.alert("Error", "Please enter both email and password");
      return;
    }

    const result = await login(email, password);
    if (result.challenge) {
      setPassword("");
      setChallenge(result.challenge);
      setRecovery(
        !result.challenge.authenticator &&
          !result.challenge.workspace_mfa_setup,
      );
    }
    if (!result.success) {
      Alert.alert("Login Failed", result.error || "Invalid credentials");
    }
  };

  async function verify() {
    if (verificationBusy || !challenge) return;
    setVerificationBusy(true);
    try {
      if (verified) await finishLogin(verified);
      else if (challenge.workspace_mfa_setup && !setup)
        setSetup(await startMfaSetup(challenge.pending));
      else {
        const result = await verifyMfa(
          setup?.pending || challenge.pending,
          proof,
          recovery ? "recovery" : "totp",
          !!setup,
        );
        setProof("");
        if (result.recovery_codes?.length) setVerified(result);
        else await finishLogin(result);
      }
    } catch (error) {
      Alert.alert(
        "Verification failed",
        error instanceof Error ? error.message : "Try again.",
      );
    } finally {
      setVerificationBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={styles.container}
      keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
    >
      <View style={styles.header}>
        <Ionicons name="car-outline" size={60} color="#16734A" />
        <Text
          style={[
            styles.title,
            { color: theme === "dark" ? "#fff" : "#16734A" },
          ]}
        >
          KriyoConnect Driver
        </Text>
        <Text
          style={[
            styles.subtitle,
            { color: theme === "dark" ? "#aaa" : "#666" },
          ]}
        >
          Sign in to continue
        </Text>
      </View>

      {challenge ? (
        <ScrollView keyboardShouldPersistTaps="handled">
          <View style={styles.form}>
            <Text style={[styles.subtitle, { color: textColor }]}>
              Verify your sign-in
            </Text>
            {verified?.recovery_codes ? (
              <>
                <Text style={{ color: textColor }}>
                  Save these one-time recovery codes somewhere safe.
                </Text>
                {verified.recovery_codes.map((code) => (
                  <Text
                    key={code}
                    selectable
                    style={{ color: textColor, paddingVertical: 2 }}
                  >
                    {code}
                  </Text>
                ))}
              </>
            ) : challenge.workspace_mfa_setup && !setup ? (
              <Text style={{ color: textColor }}>
                Your workspace requires a verification method. Set up an
                authenticator app to continue.
              </Text>
            ) : (
              <>
                {setup && (
                  <Text selectable style={{ color: textColor }}>
                    Add this key to your authenticator app: {setup.secret}
                  </Text>
                )}
                <View style={styles.inputGroup}>
                  <TextInput
                    style={[styles.input, { color: textColor }]}
                    value={proof}
                    onChangeText={setProof}
                    accessibilityLabel={
                      recovery ? "Recovery code" : "Authenticator code"
                    }
                    placeholder={recovery ? "Recovery code" : "Six-digit code"}
                    maxLength={recovery ? 27 : 6}
                    autoComplete={recovery ? "off" : "one-time-code"}
                    keyboardType={recovery ? "default" : "number-pad"}
                  />
                </View>
                {challenge.authenticator && (
                  <TouchableOpacity
                    onPress={() => {
                      setRecovery((value) => !value);
                      setProof("");
                    }}
                    disabled={verificationBusy}
                  >
                    <Text style={styles.forgotText}>
                      {recovery
                        ? "Use an authenticator code"
                        : "Use a recovery code"}
                    </Text>
                  </TouchableOpacity>
                )}
                {!setup && !challenge.authenticator && (
                  <Text style={{ color: textColor }}>
                    Use a recovery code here, or sign in with your passkey on
                    the web.
                  </Text>
                )}
              </>
            )}
            <TouchableOpacity
              style={styles.loginButton}
              onPress={verify}
              disabled={
                verificationBusy ||
                (!verified &&
                  (!challenge.workspace_mfa_setup || !!setup) &&
                  !proof.trim())
              }
            >
              <Text style={styles.buttonText}>
                {verified
                  ? "I’ve saved my recovery codes"
                  : challenge.workspace_mfa_setup && !setup
                    ? "Set up authenticator"
                    : "Verify and continue"}
              </Text>
            </TouchableOpacity>
            {!verified && (
              <TouchableOpacity
                onPress={() => {
                  setChallenge(undefined);
                  setSetup(undefined);
                  setProof("");
                  setRecovery(false);
                }}
                disabled={verificationBusy}
              >
                <Text style={styles.forgotText}>Back to sign in</Text>
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>
      ) : (
        <View style={styles.form}>
          <View style={styles.inputGroup}>
            <Ionicons
              name="mail"
              size={20}
              color="#999"
              style={styles.inputIcon}
            />
            <TextInput
              style={[
                styles.input,
                { color: theme === "dark" ? "#fff" : "#000" },
              ]}
              placeholder="Email"
              placeholderTextColor={theme === "dark" ? "#666" : "#999"}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
            />
          </View>

          <View style={styles.inputGroup}>
            <Ionicons
              name="lock-closed"
              size={20}
              color="#999"
              style={styles.inputIcon}
            />
            <TextInput
              style={[
                styles.input,
                { color: theme === "dark" ? "#fff" : "#000" },
              ]}
              placeholder="Password"
              placeholderTextColor={theme === "dark" ? "#666" : "#999"}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoComplete="password"
            />
            <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
              <Ionicons
                name={showPassword ? "eye-off" : "eye"}
                size={20}
                color="#999"
              />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.loginButton, isLoading && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.buttonText}>Sign In</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.forgotButton}
            onPress={() =>
              Alert.alert(
                "Forgot Password",
                "Contact your admin to reset password",
              )
            }
          >
            <Text style={styles.forgotText}>Forgot Password?</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.footer}>
        <Text style={{ color: theme === "dark" ? "#666" : "#999" }}>
          KriyoConnect Fleet Management System
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
    padding: 24,
    justifyContent: "center",
  },
  header: {
    alignItems: "center",
    marginBottom: 32,
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    marginTop: 12,
  },
  subtitle: {
    fontSize: 16,
    marginTop: 4,
  },
  form: {
    width: "100%",
    maxWidth: 400,
    alignSelf: "center",
  },
  inputGroup: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f5f5f5",
    borderRadius: 12,
    paddingHorizontal: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#e0e0e0",
  },
  inputIcon: {
    marginRight: 12,
  },
  input: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 14,
  },
  loginButton: {
    backgroundColor: "#16734A",
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 8,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  buttonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
  forgotButton: {
    marginTop: 16,
    alignSelf: "center",
  },
  forgotText: {
    color: "#16734A",
    fontSize: 14,
    fontWeight: "500",
  },
  footer: {
    marginTop: 32,
    alignItems: "center",
  },
});
