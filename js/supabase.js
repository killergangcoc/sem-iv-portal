(() => {
	const config = window.SEM4_CONFIG || {};
	const sdk = window.supabase;
	const hasPublicConfig = typeof config.supabaseUrl === "string" &&
		config.supabaseUrl.trim() !== "" &&
		typeof config.supabaseAnonKey === "string" &&
		config.supabaseAnonKey.trim() !== "";

	window.SEM4_SUPABASE = null;

	if (!hasPublicConfig || !sdk || typeof sdk.createClient !== "function") return;

	window.SEM4_SUPABASE = sdk.createClient(config.supabaseUrl, config.supabaseAnonKey, {
		auth: {
			autoRefreshToken: true,
			detectSessionInUrl: false,
			persistSession: true
		}
	});
})();
