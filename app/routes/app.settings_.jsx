import { useEffect, useState } from "react";
import { useLoaderData, useFetcher } from "@remix-run/react";
import {
  Page,
  Card,
  Text,
  TextField,
  RangeSlider,
  Button,
  BlockStack,
  Banner,
} from "@shopify/polaris";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";

const BACKEND_URL = process.env.BACKEND_URL || "https://jg84ww84400kskcgs8sssc48.154.38.169.116.sslip.io";
const BACKEND_TIMEOUT_MS = 8000;

const DEFAULT_TEMPLATE =
  "Salam {{name}}! Aapka order {{order}} PKR {{amount}} ka place ho gaya hai. Confirm karne ke liye YES bhejein, cancel karne ke liye NO bhejein.";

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

  try {
    const res = await fetchWithTimeout(
      `${BACKEND_URL}/api/settings?shop=${encodeURIComponent(shop)}`,
    );
    const settings = await res.json();
    return { shop, settings, error: null };
  } catch (err) {
    const message =
      err.name === "AbortError" ? "Backend did not respond in time" : err.message;
    return { shop, settings: null, error: message };
  }
};

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  const formData = await request.formData();
  const message_template = formData.get("message_template");
  const no_response_hours = Number(formData.get("no_response_hours"));

  try {
    const res = await fetchWithTimeout(
      `${BACKEND_URL}/api/settings?shop=${encodeURIComponent(shop)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message_template, no_response_hours }),
      },
    );
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      return { ok: false, error: body.error || "Failed to save settings" };
    }
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: err.message };
  }
};

function renderPreview(template) {
  return template
    .replaceAll("{{name}}", "Ahmed")
    .replaceAll("{{order}}", "#1234")
    .replaceAll("{{amount}}", "2500");
}

export default function Settings() {
  const initial = useLoaderData();
  const fetcher = useFetcher();
  const shopify = useAppBridge();

  const [template, setTemplate] = useState(
    initial.settings?.message_template || DEFAULT_TEMPLATE,
  );
  const [hours, setHours] = useState(
    initial.settings?.no_response_hours ?? 24,
  );

  useEffect(() => {
    if (!fetcher.data) return;
    if (fetcher.data.ok) {
      shopify.toast.show("Settings saved successfully");
    } else if (fetcher.data.error) {
      shopify.toast.show("Failed to save settings", { isError: true });
    }
  }, [fetcher.data, shopify]);

  const handleSave = () => {
    fetcher.submit(
      {
        message_template: template,
        no_response_hours: String(hours),
      },
      { method: "POST" },
    );
  };

  const isSaving = fetcher.state !== "idle";

  return (
    <Page
      title="Settings"
      primaryAction={{
        content: "Save Settings",
        onAction: handleSave,
        loading: isSaving,
      }}
    >
      <BlockStack gap="500">
        {initial.error && (
          <Banner tone="critical" title="Could not load settings">
            <p>{initial.error}</p>
          </Banner>
        )}

        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Message Template
            </Text>
            <Text as="p">
              Customize the WhatsApp message sent to customers.
            </Text>
            <Text as="p" tone="subdued">
              Use {"{{name}}"} for customer name, {"{{order}}"} for order
              number, {"{{amount}}"} for order total.
            </Text>
            <TextField
              label="Message template"
              labelHidden
              value={template}
              onChange={setTemplate}
              multiline={4}
              autoComplete="off"
            />
            <BlockStack gap="200">
              <Text as="h3" variant="headingSm">
                Live preview
              </Text>
              <Text as="p" tone="subdued">
                {renderPreview(template)}
              </Text>
            </BlockStack>
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              No Response Timeout
            </Text>
            <RangeSlider
              label="Mark order as No Response after how many hours?"
              min={1}
              max={48}
              step={1}
              value={hours}
              onChange={setHours}
              output
              helpText="If customer does not reply within this time, order will be tagged as No Response automatically."
            />
          </BlockStack>
        </Card>

        <Button variant="primary" onClick={handleSave} loading={isSaving}>
          Save Settings
        </Button>
      </BlockStack>
    </Page>
  );
}
