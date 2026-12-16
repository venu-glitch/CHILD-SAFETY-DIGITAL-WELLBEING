# Day-1 Store, Entitlement & Compliance Checklist

Complete these items in parallel with Phase 0/1 engineering so store reviews do not block mobile releases.

## 1. Apple (iOS / iPadOS)
- [ ] Enroll legal entity in **Apple Developer Program (Organization)** (requires D-U-N-S number).
- [ ] Submit **Family Controls Entitlement** request (`com.apple.developer.family-controls`) with architecture diagram explaining guardian-authorized setup.
- [ ] Prepare App Review demo video showing `AuthorizationCenter.shared.requestAuthorization(for: .child)` and `ManagedSettingsStore` restrictions.
- [ ] Verify App Privacy nutrition labels declare zero tracking, zero ads, zero third-party ad SDKs.

## 2. Google Play (Android)
- [ ] Enroll legal entity in **Google Play Console (Organization)** and complete D-U-N-S verification.
- [ ] Submit **VpnService Policy Declaration** (parental-control domain filtering, local-only packet inspection, zero remote traffic proxying/logging).
- [ ] Maintain **Limited Child Build** without `BIND_ACCESSIBILITY_SERVICE` or `BIND_NOTIFICATION_LISTENER_SERVICE` so Play Protect and Play Review do not reject test/production APKs.
- [ ] Complete **Families Policy** & **Data Safety** forms (no ads, no behavioral profiling, COPPA/PIPEDA deletion link).

## 3. Chrome Web Store (Desktop Extension)
- [ ] Register Chrome Web Store developer account.
- [ ] Justify minimal Manifest V3 permissions (`storage`, `alarms`, `tabs`, host permissions scoped to supported surfaces).
- [ ] Publish Privacy Policy URL documenting zero browsing-history storage and retention windows.

## 4. Privacy & Legal (Canada Launch Market 1)
- [ ] Complete Privacy Impact Assessment (PIA) aligned with **PIPEDA**, **Quebec Law 25**, and **2026 OPC Children's Privacy Code**.
- [ ] Verify default data retention jobs: 30d decision summaries, 90d resolved approvals, 365d guardian audit logs.
- [ ] Validate end-to-end `GET /v1/privacy/export` and `POST /v1/privacy/delete-request` cascade deletion.
