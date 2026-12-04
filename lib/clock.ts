/** The current time in whole seconds. Server pages read it through here, not Date.now() in the component. */
export function currentTime() {
  return Math.floor(Date.now() / 1000);
}
