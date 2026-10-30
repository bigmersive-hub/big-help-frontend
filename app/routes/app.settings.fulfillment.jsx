import { useEffect, useRef, useState } from "react";
import { useLoaderData, useFetcher } from "@remix-run/react";
import {
  Page,
  Card,
  Text,
  Badge,
  TextField,
  RangeSlider,
  Select,
  Checkbox,
  Button,
  BlockStack,
  InlineStack,
  Banner,
} from "@shopify/polaris";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";

const BACKEND_URL = process.env.BACKEND_URL || "https://jg84ww84400kskcgs8sssc48.154.38.169.116.sslip.io";
const BACKEND_TIMEOUT_MS = 8000;

const COURIER_OPTIONS = ["Leopards", "TCS", "M&P", "BlueEX", "PostEx", "Trax"];

const DEFAULT_TEMPLATE = `Hey *{{name}}*,

Great news — aapka order *{{order}}* pack ho kar dispatch ho gaya hai! 🚚

📍 Courier: {{courier}}
📦 Tracking Number: {{tracking}}

Track karein 👇
{{tracking_url}}

Shukriya humein choose karne ke liye! 💚`;

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BACKEND_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function describeError(err) {
  return err?.name === "AbortError" ? "Backend did not respond in time" : err.message;
}

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  try {
    const res = await fetchWithTimeout(
      `${BACKEND_URL}/api/settings?shop=${encodeURIComponent(shop)}`,
    );
    if (!res.ok) {
      throw new Error(`Backend returned ${res.status}`);
    }
    const settings = await res.json();
    return { shop, settings, error: null };
  } catch (err) {
    return { shop, settings: null, error: describeError(err) };
  }
};

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  const formData = await request.formData();
  const intent = formData.get("intent");

  if (intent === "toggle") {
    const automation = formData.get("automation");
    const enabled = formData.get("enabled") === "true";

    try {
      const res = await fetchWithTimeout(
        `${BACKEND_URL}/api/automations/toggle?shop=${encodeURIComponent(shop)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ automation, enabled }),
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        return { ok: false, error: body.error || "Failed to save setting" };
      }
      return { ok: true, error: null };
    } catch (err) {
      return { ok: false, error: describeError(err) };
    }
  }

  const shipping_message_template = formData.get("shipping_message_template");
  const courier_name = formData.get("courier_name");
  const fulfillment_delay_minutes = Number(formData.get("fulfillment_delay_minutes"));

  try {
    const res = await fetchWithTimeout(
      `${BACKEND_URL}/api/settings?shop=${encodeURIComponent(shop)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shipping_message_template,
          courier_name,
          fulfillment_delay_minutes,
        }),
      },
    );
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      return { ok: false, error: body.error || "Failed to save settings" };
    }
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: describeError(err) };
  }
};

function renderPreview(template) {
  return template
    .replaceAll("{{name}}", "Ahmed")
    .replaceAll("{{order}}", "#1234")
    .replaceAll("{{courier}}", "Leopards")
    .replaceAll("{{tracking}}", "LP123456789")
    .replaceAll("{{tracking_url}}", "https://leopardscourier.com/track/LP123456789")
    .replaceAll("{{items}}", "T-Shirt x 1");
}

export default function FulfillmentSettings() {
  const initial = useLoaderData();
  const saveFetcher = useFetcher();
  const toggleFetcher = useFetcher();
  const shopify = useAppBridge();

  const [enabled, setEnabled] = useState(
    Boolean(initial.settings?.shipping_notification_enabled),
  );
  const [template, setTemplate] = useState(
    initial.settings?.shipping_message_template || DEFAULT_TEMPLATE,
  );
  const [courier, setCourier] = useState(initial.settings?.courier_name || "Leopards");
  const [delayMinutes, setDelayMinutes] = useState(
    initial.settings?.fulfillment_delay_minutes ?? 0,
  );

  const previousEnabled = useRef(enabled);

  const handleToggle = (checked) => {
    previousEnabled.current = enabled;
    setEnabled(checked);
    toggleFetcher.submit(
      { intent: "toggle", automation: "shipping", enabled: String(checked) },
      { method: "POST" },
    );
  };

  useEffect(() => {
    if (!toggleFetcher.data) return;
    if (toggleFetcher.data.ok) {
      shopify.toast.show("Setting saved");
    } else {
      setEnabled(previousEnabled.current);
      shopify.toast.show(toggleFetcher.data.error || "Failed to save setting", { isError: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toggleFetcher.data]);

  useEffect(() => {
    if (!saveFetcher.data) return;
    if (saveFetcher.data.ok) {
      shopify.toast.show("Setting saved");
    } else if (saveFetcher.data.error) {
      shopify.toast.show(saveFetcher.data.error || "Failed to save setting", { isError: true });
    }
  }, [saveFetcher.data, shopify]);

  const handleSave = () => {
    saveFetcher.submit(
      {
        shipping_message_template: template,
        courier_name: courier,
        fulfillment_delay_minutes: String(delayMinutes),
      },
      { method: "POST" },
    );
  };

  const isSaving = saveFetcher.state !== "idle";
  const isToggling = toggleFetcher.state !== "idle";

  return (
    <Page
      title="Order Fulfillment Settings"
      backAction={{ content: "Home", url: "/app" }}
      primaryAction={{
        content: "Save",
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
          <InlineStack align="space-between" blockAlign="center" gap="400">
            <BlockStack gap="050">
              <InlineStack gap="200" blockAlign="center">
                <Text as="span" fontWeight="bold">
                  Order Fulfillment
                </Text>
                <Badge tone={enabled ? "success" : undefined}>{enabled ? "On" : "Off"}</Badge>
              </InlineStack>
              <Text as="p" tone="subdued">
                Notify customers via WhatsApp when their order ships, with
                courier tracking
              </Text>
            </BlockStack>
            <Checkbox
              label="Toggle Order Fulfillment"
              labelHidden
              checked={enabled}
              disabled={isToggling}
              onChange={handleToggle}
            />
          </InlineStack>
        </Card>

        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Fulfillment Message
            </Text>
            <Text as="p" tone="subdued">
              Customize the message sent when an order ships. Use{" "}
              {"{{name}}"}, {"{{order}}"}, {"{{courier}}"}, {"{{tracking}}"},{" "}
              {"{{tracking_url}}"}, {"{{items}}"} as placeholders.
            </Text>
            <TextField
              label="Fulfillment message"
              labelHidden
              value={template}
              onChange={setTemplate}
              multiline={8}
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
              Courier
            </Text>
            <Select
              label="Courier"
              labelHidden
              options={COURIER_OPTIONS}
              value={courier}
              onChange={setCourier}
            />
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Fulfillment Delay
            </Text>
            <RangeSlider
              label="Wait before sending"
              min={0}
              max={60}
              step={5}
              value={delayMinutes}
              onChange={setDelayMinutes}
              output
              suffix={<Text as="span">{delayMinutes} min</Text>}
              helpText="0 means the message is sent immediately after the order is fulfilled"
            />
          </BlockStack>
        </Card>

        <Button variant="primary" onClick={handleSave} loading={isSaving}>
          Save
        </Button>
      </BlockStack>
    </Page>
  );
}
