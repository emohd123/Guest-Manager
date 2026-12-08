import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, test } from "node:test";
import {
  createBenefitHostedCheckout,
  decryptBenefitPayload,
  isBenefitGatewayEnabled,
  isCaptured,
} from "../src/lib/benefit-gateway.ts";

const originalEnv = Object.fromEntries(
  ["BENEFIT_GATEWAY_ENABLED", "BENEFIT_GATEWAY_TRANPORTAL_ID", "BENEFIT_GATEWAY_TRANPORTAL_PASSWORD", "BENEFIT_GATEWAY_RESOURCE_KEY", "BENEFIT_GATEWAY_MODE"].map((key) => [key, process.env[key]]),
);
const originalFetch = globalThis.fetch;
const resourceKey = "0123456789abcdef0123456789abcdef";
const iv = Buffer.from("PGKEYENCDECIVSPC");

function encrypt(value) {
  const cipher = crypto.createCipheriv("aes-256-cbc", Buffer.from(resourceKey), iv);
  return Buffer.concat([cipher.update(encodeURIComponent(JSON.stringify([value])), "utf8"), cipher.final()]).toString("hex").toUpperCase();
}

before(() => {
  process.env.BENEFIT_GATEWAY_ENABLED = "true";
  process.env.BENEFIT_GATEWAY_TRANPORTAL_ID = "sandbox-id";
  process.env.BENEFIT_GATEWAY_TRANPORTAL_PASSWORD = "sandbox-password";
  process.env.BENEFIT_GATEWAY_RESOURCE_KEY = resourceKey;
  process.env.BENEFIT_GATEWAY_MODE = "test";
});

after(() => {
  globalThis.fetch = originalFetch;
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test("test gateway configuration and encrypted callback can be decoded", () => {
  assert.equal(isBenefitGatewayEnabled(), true);
  const result = decryptBenefitPayload(encrypt({ result: "CAPTURED", amt: "137.500", currencycode: "048" }));
  assert.equal(isCaptured(result), true);
  assert.equal(result.amt, "137.500");
  assert.throws(() => decryptBenefitPayload("not hex"), /Invalid BENEFIT gateway payload/);
});

test("hosted checkout encrypts exact BHD amount and order binding", async () => {
  globalThis.fetch = async (url, init) => {
    assert.equal(url, "https://test.benefit-gateway.bh/payment/API/hosted.htm");
    const request = JSON.parse(init.body);
    assert.equal(request[0].id, "sandbox-id");
    const payload = decryptBenefitPayload(request[0].trandata);
    assert.equal(payload.amt, "137.500");
    assert.equal(payload.trackId, "123456789012345");
    assert.equal(payload.udf1, "order-1");
    assert.equal(payload.udf2, "company-1");
    assert.equal(payload.udf3, "event-1");
    return new Response(JSON.stringify([{ status: "1", result: "pay-1:https://test.benefit-gateway.bh/payment/hosted.htm" }]), { status: 200 });
  };
  const checkout = await createBenefitHostedCheckout({
    amountInHundredths: 13750,
    orderId: "order-1",
    trackId: "123456789012345",
    origin: "https://preview.example.test",
    companyId: "company-1",
    eventId: "event-1",
  });
  assert.equal(new URL(checkout.checkoutUrl).searchParams.get("PaymentID"), "pay-1");
});

test("gateway cannot redirect a payer to an unexpected host", async () => {
  globalThis.fetch = async () => new Response(JSON.stringify([{ status: "1", result: "pay-1:https://not-benefit.example/payment" }]), { status: 200 });
  await assert.rejects(
    createBenefitHostedCheckout({ amountInHundredths: 100, orderId: "order-1", trackId: "123456789012345", origin: "https://preview.example.test", companyId: "company-1", eventId: "event-1" }),
    /unexpected payment destination/,
  );
});
