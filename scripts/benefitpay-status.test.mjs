import test from "node:test";
import assert from "node:assert/strict";
import { benefitPaySignature, checkBenefitPayStatus, validateBenefitPayStatus } from "../src/lib/benefitpay-status.ts";

const expected = { merchantId: "merchant", reference: "order-123", amountFils: 125500, currency: "BHD" };
const body = { meta: { status: "OK" }, response: { reference_number: "order-123", amount: "125.500", currency: "048", status: "success" } };
test("requires matching status, reference, exact amount and currency", () => {
  assert.equal(validateBenefitPayStatus(body, expected), "confirmed");
  for (const changed of [{ reference_number: "wrong" }, { amount: "125.501" }, { currency: "USD" }, { status: "pending" }]) {
    assert.equal(validateBenefitPayStatus({ ...body, response: { ...body.response, ...changed } }, expected), "pending");
  }
  assert.equal(validateBenefitPayStatus({ ...body, response: { ...body.response, status: "failed" } }, expected), "failed");
  assert.equal(validateBenefitPayStatus({ meta: { status: "FAILED" } }, expected), "pending");
});
test("signature is deterministic regardless of parameter ordering", () => {
  assert.equal(benefitPaySignature({ b: "2", a: "1" }, "secret"), benefitPaySignature({ a: "1", b: "2" }, "secret"));
});
test("uses the configured official HTTPS host and signs server request", async () => {
  let called = false;
  const mockFetch = async (url, init) => { called = true; assert.equal(url.hostname, "www.test-benefitpay.bh"); assert.equal(init.headers["X-FOO-Signature-Type"], "KEYVAL"); assert.ok(init.headers["X-FOO-Signature"]); return new Response(JSON.stringify(body), { status: 200 }); };
  assert.equal(await checkBenefitPayStatus(expected, { baseUrl: "https://www.test-benefitpay.bh", clientId: "client", secret: "test-secret" }, mockFetch), "confirmed");
  assert.ok(called);
  await assert.rejects(checkBenefitPayStatus(expected, { baseUrl: "https://evil.example", clientId: "client", secret: "test-secret" }, mockFetch));
});
