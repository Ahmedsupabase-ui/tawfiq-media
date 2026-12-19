import React from "react";
import { createRoot } from "react-dom/client";
import { ClerkProvider } from "@clerk/react";
import App from "./App.jsx";
import AdminPortal from "./admin/AdminPortal.jsx";
import "./styles.css";

const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
const isAdminRoute = window.location.pathname.replace(/\/$/, "") === "/admin";

function MissingClerkConfiguration() {
  return (
    <main className="admin-config-message" dir="rtl">
      <h1>لوحة إدارة التوفيق ميديا</h1>
      <p>لم يتم إعداد مفتاح Clerk العام في بيئة النشر بعد.</p>
      <p>أضف VITE_CLERK_PUBLISHABLE_KEY إلى متغيرات بيئة المشروع ثم أعد النشر.</p>
      <a href="/">العودة إلى الموقع</a>
    </main>
  );
}

function Root() {
  if (!isAdminRoute) return <App />;
  if (!publishableKey) return <MissingClerkConfiguration />;

  return (
    <ClerkProvider publishableKey={publishableKey}>
      <AdminPortal />
    </ClerkProvider>
  );
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
