# Balena kiosk acceptance

Use a test device with a synthetic account. Check the target architecture and
fleet before deployment. Pin a draft to the test device for hardware checks.

1. Boot the kiosk and check its health endpoint at `http://127.0.0.1:3007/healthz`.
2. Check Wi-Fi onboarding, recovery after a disconnection and captive portal handling.
3. Verify both speaker channels, audio input, camera permissions and the local preview.
4. Test display blanking, touch wake, hardware controls and restart behavior.
5. Turn off remote debugging and remove any temporary test credentials.
