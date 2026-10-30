import { useEffect, useRef, useState } from "react";
import { useLoaderData, useFetcher } from "@remix-run/react";
import {
  Page,
  Card,
  Banner,
  Checkbox,
  Text,
  Spinner,
  Button,
  BlockStack,
  InlineStack,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";

const BACKEND_URL = process.env.BACKEND_URL || "https://jg84ww84400kskcgs8sssc48.154.38.169.116.sslip.io";
const BACKEND_TIMEOUT_MS = 8000;

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BACKEND_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  const url = new URL(request.url);
  const poll = url.searchParams.get("poll");

  try {
    if (poll === "qr") {
      const res = await fetchWithTimeout(
        `${BACKEND_URL}/api/whatsapp/qr?shop=${encodeURIComponent(shop)}`,
      );
      const qrData = await res.json();
      return { type: "qr", shop, ...qrData, error: null };
    }

    if (poll === "status") {
      const res = await fetchWithTimeout(
        `${BACKEND_URL}/api/whatsapp/status?shop=${encodeURIComponent(shop)}`,
      );
      const statusData = await res.json();
      return { type: "status", shop, ...statusData, error: null };
    }

    const res = await fetchWithTimeout(
      `${BACKEND_URL}/api/whatsapp/status?shop=${encodeURIComponent(shop)}`,
    );
    const status = await res.json();
    return { type: "initial", shop, status, error: null };
  } catch (err) {
    const message =
      err.name === "AbortError" ? "Backend did not respond in time" : err.message;
    return { type: poll || "initial", shop, error: message };
  }
};

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  try {
    await fetchWithTimeout(
      `${BACKEND_URL}/api/whatsapp/disconnect?shop=${encodeURIComponent(shop)}`,
      { method: "POST" },
    );
    return { disconnected: true, error: null };
  } catch (err) {
    return { disconnected: false, error: err.message };
  }
};

export default function Connect() {
  const initial = useLoaderData();
  const qrFetcher = useFetcher();
  const statusFetcher = useFetcher();
  const disconnectFetcher = useFetcher();

  const initiallyConnected = initial.status?.connected;
  const [agreed, setAgreed] = useState(Boolean(initiallyConnected));
  const [step, setStep] = useState(initiallyConnected ? 3 : 1);
  const [phone, setPhone] = useState(initial.status?.phone || null);

  useEffect(() => {
    if (agreed && step === 1) {
      setStep(2);
      qrFetcher.load("/app/connect?poll=qr");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agreed]);

  const qrDataRef = useRef(qrFetcher.data);
  useEffect(() => {
    qrDataRef.current = qrFetcher.data;
  }, [qrFetcher.data]);

  useEffect(() => {
    if (step !== 2 || qrFetcher.data?.qr) return undefined;
    const interval = setInterval(() => {
      if (qrDataRef.current?.status === "connected") {
        clearInterval(interval);
        return;
      }
      qrFetcher.load("/app/connect?poll=qr");
    }, 3000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, qrFetcher.data]);

  useEffect(() => {
    if (step !== 2) return undefined;
    const interval = setInterval(() => {
      statusFetcher.load("/app/connect?poll=status");
    }, 3000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  useEffect(() => {
    if (statusFetcher.data?.type === "status" && statusFetcher.data.connected) {
      setPhone(statusFetcher.data.phone);
      setStep(3);
    }
  }, [statusFetcher.data]);

  useEffect(() => {
    if (disconnectFetcher.data?.disconnected) {
      setStep(1);
      setAgreed(false);
      setPhone(null);
    }
  }, [disconnectFetcher.data]);

  const handleDisconnect = () => {
    disconnectFetcher.submit({}, { method: "POST" });
  };

  const qrImage = qrFetcher.data?.qr;

  return (
    <Page title="Connect WhatsApp">
      <BlockStack gap="500">
        <Banner tone="warning" title="Important: Read before connecting">
          <BlockStack gap="300">
            <Text as="p">
              Connecting via device link uses an unofficial WhatsApp method.
              Meta can ban your WhatsApp number if automation is detected. We
              strongly recommend using a dedicated number for your store, not
              your primary business number.
            </Text>
            <Checkbox
              label="I understand the risk and want to proceed"
              checked={agreed}
              onChange={(value) => setAgreed(value)}
              disabled={step === 3}
            />
          </BlockStack>
        </Banner>

        {agreed && step === 2 && (
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingMd">
                Scan QR Code with WhatsApp
              </Text>
              <Text as="p">
                Open WhatsApp on your phone → Menu (3 dots) → Linked Devices →
                Link a Device → Scan this QR code
              </Text>
              {qrImage ? (
                <img
                  src={qrImage}
                  alt="WhatsApp QR code"
                  style={{ width: 260, height: 260 }}
                />
              ) : qrFetcher.data?.error ? (
                <Text as="p" tone="critical">
                  Failed to load QR code: {qrFetcher.data.error}
                </Text>
              ) : (
                <Spinner accessibilityLabel="Loading QR code" size="large" />
              )}
            </BlockStack>
          </Card>
        )}

        {step === 3 && (
          <BlockStack gap="400">
            <Banner tone="success" title="WhatsApp connected successfully!" />
            <Card>
              <BlockStack gap="400">
                <Text as="p">
                  Connected number: <strong>{phone || "Unknown"}</strong>
                </Text>
                <InlineStack gap="300">
                  <Button url="/app" variant="primary">
                    Go to Dashboard
                  </Button>
                  <Button
                    onClick={handleDisconnect}
                    loading={disconnectFetcher.state !== "idle"}
                    tone="critical"
                  >
                    Disconnect
                  </Button>
                </InlineStack>
              </BlockStack>
            </Card>
          </BlockStack>
        )}
      </BlockStack>
    </Page>
  );
}
