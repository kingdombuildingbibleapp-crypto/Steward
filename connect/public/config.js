// One-time setup. Register a Netlify OAuth app (app.netlify.com/applications),
// set its Redirect URI to this site's /callback.html, and paste the Client ID below.
// The Client ID is public (not a secret).
window.STEWARD_CONNECT = {
  NETLIFY_CLIENT_ID: "",
  REDIRECT_URI: location.origin + "/callback.html"
};
