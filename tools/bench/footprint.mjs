/** Megabytes that the page's process and the graphics process take of the machine by the system's count, and what Chrome says they are for. */
export async function footprint(browser) {
  const cdp = await browser.newBrowserCDPSession();
  const events = [];
  cdp.on('Tracing.dataCollected', ({ value }) => events.push(...value));
  await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['disabled-by-default-memory-infra'], excludedCategories: ['*'], memoryDumpConfig: {} } });
  await cdp.send('Tracing.requestMemoryDump', { levelOfDetail: 'detailed' });
  const done = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve));
  await cdp.send('Tracing.end');
  await done;
  const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
  await cdp.detach();
  const graphics = processInfo.find((p) => p.type === 'GPU').id;
  const mb = (hex) => parseInt(hex, 16) / 2 ** 20;
  const all = {};
  for (const { pid, args } of events) {
    if (!args?.dumps) continue;
    const p = (all[pid] ??= { pid, total: 0, parts: {} });
    if (args.dumps.process_totals) p.total = mb(args.dumps.process_totals.private_footprint_bytes);
    for (const [name, { attrs }] of Object.entries(args.dumps.allocators ?? {})) if (attrs.size) p.parts[name] = mb(attrs.size.value);
  }
  const page = processInfo.filter((p) => p.type === 'renderer' && all[p.id]).map((p) => all[p.id]);
  return { graphics: all[graphics], page: page.toSorted((a, b) => b.total - a.total)[0] };
}
