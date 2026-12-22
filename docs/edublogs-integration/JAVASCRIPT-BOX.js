(function () {
  "use strict";

  var source =
    "https://cdn.jsdelivr.net/gh/ProfessorMinty/HughesWebAssets-Source@" +
    "8508bbaf2110fa04ce53114fd4391fb34ddfd9f0/" +
    "releases/photo-album/2026.12.21.6/bootstrap.js";
  var reader = "https://hrv-photo-album.drminty17.workers.dev";

  function injectPhotoAlbum() {
    var mount = document.getElementById("hrv-photo-album");

    if (
      !mount ||
      mount.getAttribute("data-hrv-repository-handoff") === "started"
    ) {
      return;
    }

    mount.setAttribute(
      "data-hrv-repository-handoff",
      "started"
    );

    var loader = document.createElement("script");

    loader.src = source;
    loader.fetchPriority = "high";
    loader.crossOrigin = "anonymous";

    loader.setAttribute(
      "data-mount",
      "hrv-photo-album"
    );

    loader.setAttribute(
      "data-runtime",
      "./assets/photo-album.js"
    );

    loader.setAttribute(
      "data-stylesheet",
      "./assets/photo-album.css"
    );

    loader.setAttribute(
      "data-manifest",
      reader + "/manifest.json"
    );

    loader.setAttribute(
      "data-layout",
      "viewport"
    );

    document.head.appendChild(loader);
  }

  if (document.readyState === "loading" && !document.getElementById("hrv-photo-album")) {
    var connection = document.createElement("link");
    connection.rel = "preconnect";
    connection.crossOrigin = "anonymous";
    connection.href = reader;
    document.head.appendChild(connection);
    var hint = document.createElement("link");
    hint.rel = "preload";
    hint.as = "script";
    hint.crossOrigin = "anonymous";
    hint.fetchPriority = "high";
    hint.href = source;
    document.head.appendChild(hint);
    setTimeout(injectPhotoAlbum, 0);
    document.addEventListener(
      "DOMContentLoaded",
      injectPhotoAlbum,
      { once: true }
    );
  } else {
    injectPhotoAlbum();
  }
})();
