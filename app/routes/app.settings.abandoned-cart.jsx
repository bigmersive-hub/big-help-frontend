import { useEffect, useRef, useState } from "react";
import { useLoaderData, useFetcher } from "@remix-run/react";
import {
  Page,
  Card,
  Text,
  Badge,
  TextField,
  RangeSlider,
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

const DEFAULT_TEMPLATE = `Salam *{{name}}*! 👋

Humne dekha aapne kuch items cart mein chore diye:

{{items}}

Complete karne ke liye click karein 👇
{{checkout_url}}

Koi sawal ho tou humein message karein! 💬`;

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

  const abandoned_cart_hours = Number(formData.get("abandoned_cart_hours"));
  const abandoned_cart_template = formData.get("abandoned_cart_template");

  try {
    const res = await fetchWithTimeout(
      `${BACKEND_URL}/api/settings?shop=${encodeURIComponent(shop)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          abandoned_cart_hours,
          abandoned_cart_template,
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
    .replaceAll("{{items}}", "T-Shirt x 1, Jeans x 2")
    .replaceAll("{{checkout_url}}", "https://example.myshopify.com/checkout/abc123");
}

export default function AbandonedCartSettings() {
  const initial = useLoaderData();
  const saveFetcher = useFetcher();
  const toggleFetcher = useFetcher();
  const shopify = useAppBridge();

  const [enabled, setEnabled] = useState(
    Boolean(initial.settings?.abandoned_cart_enabled),
  );
  const [hours, setHours] = useState(initial.settings?.abandoned_cart_hours ?? 1);
  const [template, setTemplate] = useState(
    initial.settings?.abandoned_cart_template || DEFAULT_TEMPLATE,
  );

  const previousEnabled = useRef(enabled);

  const handleToggle = (checked) => {
    previousEnabled.current = enabled;
    setEnabled(checked);
    toggleFetcher.submit(
      { intent: "toggle", automation: "abandoned_cart", enabled: String(checked) },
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
        abandoned_cart_hours: String(hours),
        abandoned_cart_template: template,
      },
      { method: "POST" },
    );
  };

  const isSaving = saveFetcher.state !== "idle";
  const isToggling = toggleFetcher.state !== "idle";

  return (
    <Page
      title="Abandoned Cart Settings"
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
                  Abandoned Checkout
                </Text>
                <Badge tone={enabled ? "success" : undefined}>{enabled ? "On" : "Off"}</Badge>
              </InlineStack>
              <Text as="p" tone="subdued">
                Recover lost sales by reminding customers who abandoned their
                cart
              </Text>
            </BlockStack>
            <Checkbox
              label="Toggle Abandoned Checkout"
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
              Reminder Timing
            </Text>
            <RangeSlider
              label="Send reminder after cart abandoned for"
              min={1}
              max={24}
              step={1}
              value={hours}
              onChange={setHours}
              output
              suffix={<Text as="span">{hours} hrs</Text>}
              helpText={`Reminder will be sent ${hours} hour${hours === 1 ? "" : "s"} after the cart is abandoned`}
            />
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Reminder Message
            </Text>
            <Text as="p" tone="subdued">
              Customize the message sent to remind customers about their
              abandoned cart. Use {"{{name}}"}, {"{{items}}"},{" "}
              {"{{checkout_url}}"} as placeholders.
            </Text>
            <TextField
              label="Reminder message"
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

        <Banner tone="info" title="Marketing consent required">
          <p>
            This message is only sent to customers who opted in to marketing
            communications during checkout. Customers who didn&apos;t consent
            will not receive this message, in compliance with WhatsApp&apos;s
            messaging policies.
          </p>
        </Banner>

        <Button variant="primary" onClick={handleSave} loading={isSaving}>
          Save
        </Button>
      </BlockStack>
    </Page>
  );
}
