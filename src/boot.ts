export {};

const path = location.pathname.replace(/\/+$/, "") || "/";

if (path === "/arcade" || path.startsWith("/arcade/")) {
  await import("./arcade/app");
} else if (path === "/emerald" || path.startsWith("/emerald/")) {
  await import("./main");
} else {
  const app = document.querySelector<HTMLDivElement>("#app")!;
  document.title = "Together";
  app.innerHTML = `
    <header>
      <div>
        <p class="eyebrow">Play with friends in the browser</p>
        <h1>Together</h1>
      </div>
    </header>
    <main class="landing">
      <a class="landing-card" href="/emerald">
        <h2>Emerald Together</h2>
        <p>Play Pokemon Emerald with a few friends. Bring your own ROM.</p>
      </a>
      <a class="landing-card" href="/arcade">
        <h2>Arcade</h2>
        <p>Play classic fighting games with a friend. Bring your own ROM set, and a Neo Geo BIOS when the game needs one.</p>
      </a>
    </main>
  `;
}
