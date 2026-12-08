# BenefitPay Android integration: release prerequisites

Status: not enabled. The supplied `benefitinappsdk-1.0.27.aar` is an Android
SDK for handing a payment to the BenefitPay app. It is distinct from the
BENEFIT hosted card gateway and cannot by itself verify a payment or issue a
ticket.

Before integrating and enabling it, obtain from BENEFIT the current Android
SDK documentation and the merchant server-to-server transaction-status API,
including authentication, request and response schema, transaction identity,
and test environment details. Confirm how the SDK's documented `secretKey`
parameter is intended to be handled securely without distributing a reusable
merchant secret in the Android APK. Confirm supported Android versions and
test application/package identifiers for SDK version 1.0.27.

Implementation requirements:

1. Create an authenticated, server-priced pending order with a unique merchant
   reference before launching the SDK. Do not trust amounts from the client.
2. Do not bundle the merchant secret in JavaScript, native code, Gradle config,
   assets, logs, or version control. Use a provider-approved design for the SDK
   that does not expose a reusable secret to the client.
3. Treat every Android success or failure callback as untrusted. The backend
   must independently query or validate an authenticated server notification
   from BENEFIT and match the merchant, reference, amount, currency and status
   to the pending order.
4. Fulfil tickets exactly once with a database transaction and idempotency
   protection. Handle pending, failed, cancelled, duplicate, timed-out and
   interrupted payments without claiming a successful purchase.
5. Never log card details or credentials. Keep test and live environments and
   credentials strictly separate. Confirm the existing database and ticketing
   services are healthy before an end-to-end sandbox test.
6. Test on a real Android device with the official test BenefitPay app, then
   confirm production readiness with BENEFIT before any public release. iOS
   and website checkout require separate integrations.

The onboarding screenshot exposed a test Secret Key; request rotation from
BENEFIT before configuring or testing it.
