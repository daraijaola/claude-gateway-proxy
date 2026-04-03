module.exports = {
  apps: [{
    name:        "claude-air-proxy",
    script:      "proxy.js",
    watch:       false,
    restart_delay: 2000,
    env: {
      NODE_ENV: "production",
    },
  }],
}
