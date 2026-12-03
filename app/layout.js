export const metadata = {
  title: "Bhargavi Chicken & Mutton Center | Mallapur",
  description: "100% Fresh Halal Chicken & Eggs. 3 km Home Delivery in Mallapur, Hyderabad.",
  manifest: "/manifest.json"
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <script src="https://cdn.tailwindcss.com"></script>
        <meta name="theme-color" content="#b91c1c" />
      </head>
      <body className="bg-stone-50 text-stone-900 antialiased">{children}</body>
    </html>
  );
}
