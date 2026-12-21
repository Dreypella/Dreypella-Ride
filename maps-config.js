/*
 * Dreypella Ride maps configuration.
 *
 * Keep the provider set to "osrm" until a Maps Demo Key is supplied
 * and the Google Routes prototype has been tested.
 *
 * A Maps Demo Key is for limited prototyping only. Do not use it
 * for production. Restrict any production browser key by website
 * referrer and API.
 */
window.DREYPELLA_MAPS_CONFIG = Object.freeze({
    provider: "osrm",
    googleRoutesApiKey: "",
    allowOsrmFallback: false
});
