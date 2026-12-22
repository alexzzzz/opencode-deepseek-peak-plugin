// A no-op server part. The package is primarily a TUI plugin, but a server
// entrypoint makes the server list the package so /plugins can check and update
// the whole npm package from one place.
import { Plugin } from "@opencode/plugin"

export default Plugin.define({
  id: "deepseek-peak.server",
  setup() {},
})
