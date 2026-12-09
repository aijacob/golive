// Pulsebox client bundle (demo fixture for golive).
// The secret below is made up for the demo. It is not a real credential.
const config = {
  apiBase: "https://api.pulsebox.io",
  paymentsApiSecret: "pk9Qe2vT7xLm4RzB1nW8cY5uJ3hA6dF0",
};
document.querySelectorAll('form').forEach((f) => f.addEventListener('submit', () => console.log('submitted', config.apiBase)));
//# sourceMappingURL=app.js.map
