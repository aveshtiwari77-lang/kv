import "./globals.css";

export const metadata = {
  title: "Nesta Student — Partner Portal",
  description: "Submit and track student accommodation referrals.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
