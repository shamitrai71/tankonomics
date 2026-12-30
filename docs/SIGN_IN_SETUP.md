# Sign-in services

Google and email work without any setup. The sign-in page shows Microsoft, Apple and Facebook only after both steps below.

1. **Switch it on in Firebase.** Open the Firebase console, then Authentication, then **Sign-in method**, and add the service. It asks for an ID and a secret from that company's developer site. There, enter this as the redirect address: `https://tankonomics.web.app/__/auth/handler`
2. **Show the button.** In Admin → Branding, tick the service under **Sign-in buttons** and save.

Try the button in a private window straight away. If it says the service isn't available, untick it again and check step 1.

- **Microsoft:** useful for people who prefer a Microsoft account. Register an app in Microsoft Entra, for personal and work accounts. The secret expires, so note the date and renew it.
- **Apple:** needs a paid Apple Developer account.
- **Facebook:** needs an app that Facebook has approved for public use.

Keep the secrets in the Firebase console only. Never put them in the repository.

## Confirming an email address

Someone who signs up with an email and password gets a confirmation email from Firebase. Until they open its link they can't post, comment or message. They can ask for it again on the waiting page and in the feed. The wording is in Authentication → Templates.
