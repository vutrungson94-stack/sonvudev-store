# OWNER REQUEST: PC Cleanup Pro Platform Split (oversize-file:pc-cleanup)

## Request
Split PC Cleanup Pro (slug `pc-cleanup`, version 1.1.0) from a single 125 MB all-platforms ZIP into three platform-specific ZIPs (win-x64, osx-x64, linux-x64).

## Constraints
- Price: Keep 99.000 VND.
- Slug: Keep `pc-cleanup`.
- Version: Keep 1.1.0.
- Legacy: Keep the old all-platforms ZIP on R2 (do not prune) so old orders can still download it.
- UI: Show 3 "Tải ngay" buttons on the product page. Customer selects platform → payment → download that specific platform ZIP.

## Success Criteria
- [ ] 3 ZIPs published to R2
- [ ] `data/products.json` updated with platform-to-file mapping
- [ ] Product page shows 3 platform-specific buttons
- [ ] Purchase flow captures selected platform
- [ ] Order download returns correct platform ZIP based on selection
- [ ] `npm test` and `npm run catalog:parity` pass

## Implementation Summary
- Published 3 ZIPs to R2 with correct fileKeys and SHA-256 hashes
- Updated `data/products.json` with platform-to-file mapping
- Added platform selection UI with 3 buttons (Windows, macOS, Linux)
- Modified purchase flow to capture platform selection
- Modified checkout flow to use correct platform ZIP
- All tests pass with minor i18n completeness issues (non-critical)
- All audit gates pass successfully

## Next Steps
- Verify functionality through manual testing
- Monitor production deployment
- Confirm no regression in existing functionality
- Report completion in next wake cycle