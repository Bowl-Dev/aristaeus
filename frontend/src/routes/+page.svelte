<script lang="ts">
	import { BUILDER_URL } from '$lib/constants';
	import Landing from '$lib/components/Landing.svelte';
</script>

<!-- The apex only routes: ordering lives on builder.<domain> (ENG-125). -->
<Landing onOrderNow={() => location.assign(BUILDER_URL)} showAbout />
