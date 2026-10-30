import { useEffect, useState } from "react";
import { useLoaderData, useFetcher } from "@remix-run/react";
import {
  Page,
  Card,
  Text,
  Badge,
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
  const message_template = formData.get("message_template");
  const no_response_hours = Number(formData.get("no_response_hours"));
  const confirmation_delay_minutes = Number(formData.get("confirmation_delay_minutes"));

  try {
    const res = await fetchWithTimeout(
      `${BACKEND_URL}/api/settings?shop=${encodeURIComponent(shop)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message_template,
          no_response_hours,
          confirmation_delay_minutes,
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
    .replaceAll("{{items}}", "T-Shirt x 1")
    .replaceAll("{{amount}}", "2500")
    .replaceAll("{{address}}", "123 Main St")
    .replaceAll("{{city}}", "Lahore");
}

export default function ConfirmationSettings() {
  const initial = useLoaderData();
  const fetcher = useFetcher();
  const shopify = useAppBridge();

  const [template, setTemplate] = useState(
    initial.settings?.message_template || DEFAULT_TEMPLATE,
  );
  const [hours, setHours] = useState(initial.settings?.no_response_hours ?? 24);
  const [delayMinutes, setDelayMinutes] = useState(
    initial.settings?.confirmation_delay_minutes ?? 0,
  );

  useEffect(() => {
    if (!fetcher.data) return;
    if (fetcher.data.ok) {
      shopify.toast.show("Setting saved");
    } else if (fetcher.data.error) {
      shopify.toast.show(fetcher.data.error || "Failed to save setting", { isError: true });
    }
  }, [fetcher.data, shopify]);

  const handleSave = () => {
    fetcher.submit(
      {
        message_template: template,
        no_response_hours: String(hours),
        confirmation_delay_minutes: String(delayMinutes),
      },
      { method: "POST" },
    );
  };

  const isSaving = fetcher.state !== "idle";

  return (
    <Page
      title="Order Confirmation Settings"
      titleMetadata={<Badge tone="success">On</Badge>}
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
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Confirmation Message
            </Text>
            <Text as="p" tone="subdued">
              Customize the message your customers receive when an order is
              placed. Use {"{{name}}"}, {"{{order}}"}, {"{{items}}"},{" "}
              {"{{amount}}"}, {"{{address}}"}, {"{{city}}"} as placeholders.
            </Text>
            <TextField
              label="Confirmation message"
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
              Confirmation Delay
            </Text>
            <RangeSlider
              label="Wait before sending confirmation"
              min={0}
              max={60}
              step={5}
              value={delayMinutes}
              onChange={setDelayMinutes}
              output
              suffix={<Text as="span">{delayMinutes} min</Text>}
              helpText="0 means the message is sent immediately after the order is placed"
            />
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              No Response Timeout
            </Text>
            <RangeSlider
              label="Mark order as No Response after"
              min={1}
              max={48}
              step={1}
              value={hours}
              onChange={setHours}
              output
              suffix={<Text as="span">{hours} hrs</Text>}
              helpText="If customer does not reply within this time, order will be tagged as No Response automatically."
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
