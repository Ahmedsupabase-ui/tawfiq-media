self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      const lang =
        new URL(self.location).searchParams.get("lang") === "fr" ? "fr" : "ar";
      let item;
      try {
        const response = await fetch(
          "https://api.tawfiq-media.net/api/public/alert?language=" + lang,
        );
        item = (await response.json()).article;
      } catch {
        /* The reader may be offline. */
      }
      const path = item?.slug
        ? "/article/" + encodeURIComponent(item.slug)
        : "/";
      await self.registration.showNotification(
        item
          ? lang === "ar"
            ? "عاجل · التوفيق ميديا"
            : "Urgent · Tawfiq Media"
          : "Tawfiq Media",
        {
          body:
            item?.title ||
            (lang === "ar" ? "تصفّح آخر الأخبار" : "Voir les actualités"),
          icon: "/tawfiq-logo.webp",
          tag: "breaking",
          data: path,
        },
      );
    })(),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data || "/"));
});
