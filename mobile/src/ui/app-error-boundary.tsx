import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { reportProblem } from "../features/problemReports";

type Props = {
  children: React.ReactNode;
};

type State = {
  error: Error | null;
};

export class AppErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("[AppErrorBoundary] Unhandled render error", error, errorInfo);
    void reportProblem("crash", error.message, `${error.stack ?? ""}\n${errorInfo.componentStack ?? ""}`);
  }

  private reset = () => {
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.card}>
          <Text style={styles.eyebrow}>iTicket</Text>
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.body}>
            Sorry about that. Our team has been told. Please try again.
          </Text>
          <Text style={styles.arabic}>
            نعتذر عن هذا الخطأ. تم إبلاغ فريقنا. يرجى المحاولة مرة أخرى.
          </Text>
          <Pressable onPress={this.reset} style={styles.button}>
            <Text style={styles.buttonText}>Try again · حاول مرة أخرى</Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    backgroundColor: "#111827",
  },
  card: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 24,
    padding: 24,
    backgroundColor: "#1F2937",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    gap: 12,
  },
  eyebrow: {
    color: "#FF8B96",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  title: {
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "900",
  },
  body: {
    color: "#D1D5DB",
    fontSize: 15,
    lineHeight: 22,
  },
  arabic: {
    color: "#D1D5DB",
    fontSize: 15,
    lineHeight: 24,
    textAlign: "right",
    writingDirection: "rtl",
  },
  button: {
    marginTop: 8,
    alignSelf: "flex-start",
    backgroundColor: "#FF5A7A",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 999,
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
});
