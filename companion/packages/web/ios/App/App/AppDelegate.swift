import UIKit
import WebKit
import Capacitor

// Capacitor 7 reads these two flags via synchronous JavaScript prompts at
// document start. On iOS 27 a prompt can wait indefinitely before the scene
// becomes active. Supply only those flags before the bridge script runs.
final class CompanionViewController: CAPBridgeViewController {
    private var patchCookies = false
    private var patchHTTP = false

    override func webViewConfiguration(for config: InstanceConfiguration) -> WKWebViewConfiguration {
        patchCookies = config.getPluginConfig("CapacitorCookies").getBoolean("enabled", false)
        patchHTTP = config.getPluginConfig("CapacitorHttp").getBoolean("enabled", false)
        return super.webViewConfiguration(for: config)
    }

    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        if #available(iOS 27, *) {
            let bootstrap = """
            (() => {
                const prompt = window.prompt;
                const flags = new Map([
                    ['{"type":"CapacitorCookies.isEnabled"}', '\(patchCookies)'],
                    ['{"type":"CapacitorHttp"}', '\(patchHTTP)']
                ]);
                const restore = () => { if (window.prompt === readFlag) window.prompt = prompt; };
                function readFlag(message, ...rest) {
                    if (!flags.has(message)) return prompt.call(window, message, ...rest);
                    const value = flags.get(message);
                    flags.delete(message);
                    if (!flags.size) restore();
                    return value;
                }
                window.prompt = readFlag;
                document.addEventListener('DOMContentLoaded', restore, {once: true});
            })();
            """
            configuration.userContentController.addUserScript(
                WKUserScript(source: bootstrap, injectionTime: .atDocumentStart, forMainFrameOnly: true)
            )
        }
        return super.webView(with: frame, configuration: configuration)
    }
}

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    // Older Capacitor plugins access the application's single window.
    weak var window: UIWindow?

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        (UIApplication.shared.delegate as? AppDelegate)?.window = window
        // At cold start the JS listeners may not be ready. Capacitor's proxy
        // retains the initial URL for App.getLaunchUrl().
        if let url = connectionOptions.urlContexts.first {
            open(url)
        } else if let activity = connectionOptions.userActivities.first(where: { $0.activityType == NSUserActivityTypeBrowsingWeb }) {
            self.scene(scene, continue: activity)
        }
    }

    private func open(_ context: UIOpenURLContext) {
        var options: [UIApplication.OpenURLOptionsKey: Any] = [.openInPlace: context.options.openInPlace]
        options[.sourceApplication] = context.options.sourceApplication
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: context.url, options: options)
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        if let context = contexts.first { open(context) }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity) { _ in }
    }
}

