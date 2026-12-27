import { IconBrandApple, IconBrandGoogle, IconMail } from "@tabler/icons-react";

export const providerList = {
  "google-oauth2": {
    icon: IconBrandGoogle,
    name: "Google SSO Login",
    manageLink: "https://myaccount.google.com",
  },
  email: {
    icon: IconMail,
    name: "email",
  },
  apple: {
    icon: IconBrandApple,
    name: "Apple SSO Login",
    manageLink: "https://appleid.apple.com/",
  },
};
