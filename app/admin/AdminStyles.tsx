export default function AdminStyles() {
  return <style>{`
:root{--adm-bg:#071124;--adm-bg-wash:radial-gradient(ellipse 90% 50% at 62% -6%,rgba(56,189,248,.22),transparent 72%),radial-gradient(ellipse 65% 40% at 10% 90%,rgba(37,99,235,.16),transparent 70%);--adm-surface:#0d1a33;--adm-surface-2:#122241;--adm-surface-3:#192d54;--adm-border:rgba(148,197,255,.14);--adm-border-strong:rgba(56,189,248,.48);--adm-text:#f8fafc;--adm-muted:#94b0d6;--adm-soft:#dbeafe;--adm-blue-card:linear-gradient(135deg,#0ea5e9 0%,#2563eb 100%);--adm-blue-border:rgba(125,211,252,.38);--adm-radius:16px;--adm-shadow:0 8px 24px rgba(4,12,28,.24)}
*{box-sizing:border-box;scrollbar-width:none;-ms-overflow-style:none}*::-webkit-scrollbar{display:none;width:0;height:0}
html,body{margin:0;background:var(--adm-bg)}body{overflow-x:hidden}button,input,select,textarea{font:inherit}button{cursor:pointer}
.adm-app,.adm-loading{min-height:100vh;background:var(--adm-bg);background-image:var(--adm-bg-wash);color:var(--adm-text);font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.adm-app{display:flex;min-height:100vh;position:relative}
/* Sidebar */
.adm-sidebar{position:fixed;z-index:70;inset:0 auto 0 0;width:252px;padding:18px 12px 14px;background:rgba(7,17,36,.94);backdrop-filter:blur(14px);border-right:1px solid var(--adm-border);display:flex;flex-direction:column;overflow:auto}
.adm-brand{display:flex;align-items:center;gap:11px;padding:4px 10px 18px}
.adm-brand-mark,.adm-logo{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:var(--adm-blue-card);border:0;font-size:18px;font-weight:800;color:#fff;flex:none}
.adm-brand strong{display:block;font-size:16px;line-height:1.05;letter-spacing:-.02em;color:var(--adm-text)}
.adm-brand span{display:block;margin-top:4px;color:var(--adm-muted);font-size:10px;font-weight:700;letter-spacing:.14em}
.adm-nav-label{margin:8px 8px 7px;padding-top:11px;color:var(--adm-muted);font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;border-top:1px solid var(--adm-border)}
.adm-sidebar nav{display:grid;gap:4px}
.adm-sidebar nav button{width:100%;min-height:44px;display:flex;align-items:center;gap:12px;padding:8px 12px;border:0;background:transparent;color:var(--adm-muted);border-radius:11px;text-align:left;font-size:13px;font-weight:600;transition:background-color .16s ease,color .16s ease}
.adm-sidebar nav button:hover{color:var(--adm-text);background:rgba(56,189,248,.1)}
.adm-sidebar nav button.active{color:#38bdf8;background:rgba(56,189,248,.15);box-shadow:inset 3px 0 #38bdf8}
.adm-sidebar nav button svg{flex:none;width:21px;height:21px;stroke-width:2.35;color:var(--adm-muted);transition:color .16s ease}
.adm-sidebar nav button.active svg{color:#38bdf8;stroke-width:2.65}
.adm-side-footer{margin-top:auto;padding-top:14px;border-top:1px solid var(--adm-border)}
.adm-side-footer>button{width:100%;min-height:46px;display:inline-flex;align-items:center;justify-content:center;gap:9px}
.adm-side-footer>button svg{width:22px;height:22px;stroke-width:2.5}
/* Main shell */
.adm-main{position:relative;z-index:1;width:calc(100% - 252px);margin-left:252px;min-width:0;min-height:100vh;overflow-x:hidden;padding-bottom:40px}
.adm-header{min-height:72px;padding:14px 28px;display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:1px solid var(--adm-border);background:rgba(7,17,36,.84);backdrop-filter:blur(12px);position:sticky;top:0;z-index:40}
.adm-heading{min-width:0}
.adm-heading h1{margin:4px 0 0;font-size:22px;line-height:1.1;letter-spacing:-.03em;color:var(--adm-text)}
.adm-heading p{margin:4px 0 0;color:var(--adm-muted);font-size:13px}
.adm-eyebrow{color:var(--adm-muted);font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase}
.adm-header-right{display:flex;align-items:center;gap:10px}
.adm-refresh{display:inline-flex;align-items:center;gap:7px;min-height:40px;padding:0 14px;border:0;background:rgba(56,189,248,.12);color:#bae6fd;border-radius:11px;font-size:13px;font-weight:600;transition:background-color .16s ease}
.adm-refresh:hover{background:rgba(56,189,248,.22)}
.adm-mobile-toggle{display:none;place-items:center;width:42px;height:42px;border:0;background:rgba(56,189,248,.12);color:#bae6fd;border-radius:11px}
.adm-content{width:100%;max-width:1640px;margin:0 auto;padding:24px 28px 60px}
/* Shared surfaces */
.adm-hero,.adm-panel,.adm-form-panel,.adm-setting,.adm-security-grid>div,.adm-table-panel,.adm-section,.adm-module-card{border:0;border-radius:var(--adm-radius);background:var(--adm-surface);box-shadow:var(--adm-shadow)}
.adm-hero{padding:24px;margin:20px 28px;background:var(--adm-blue-card);color:#fff}
.adm-hero>div:first-child>span,.adm-panel-head>div>span{color:var(--adm-muted);font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase}
.adm-hero>div:first-child>span{color:rgba(224,242,254,.9)}
.adm-hero h2{margin:6px 0 8px;font-size:24px;letter-spacing:-.03em;color:#fff}
.adm-hero p{margin:0;color:rgba(224,242,254,.9);line-height:1.5;font-size:13px}
.adm-module-intro,.adm-section-intro{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;margin:0 0 18px}
.adm-module-intro h2,.adm-section-intro h2{margin:6px 0 8px;font-size:26px;letter-spacing:-.03em;color:var(--adm-text)}
.adm-module-intro p,.adm-section-intro p{margin:0;max-width:980px;color:var(--adm-muted);font-size:13px;line-height:1.55}
.adm-module-intro>div>span,.adm-section-intro>div>span{color:var(--adm-muted);font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase}
.adm-readonly,.adm-lock{display:inline-flex;align-items:center;gap:7px;flex:none;padding:8px 12px;border-radius:10px;background:rgba(56,189,248,.12);border:0;color:#bae6fd;font-size:12px;white-space:nowrap}
/* Overview */
.adm-kpis{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:12px!important;margin:0 0 16px}
.adm-kpi{position:relative;overflow:hidden;min-width:0;min-height:106px!important;padding:18px!important;border-radius:16px!important;background:var(--adm-surface)!important;border:0!important;box-shadow:var(--adm-shadow)!important;transition:transform .16s ease;color:inherit;text-align:left}
.adm-kpi:first-child{background:var(--adm-blue-card)!important;color:#fff!important}
.adm-kpi:first-child .adm-kpi-top,.adm-kpi:first-child small{color:rgba(224,242,254,.9)!important}
.adm-kpi:first-child strong{color:#fff!important}
.adm-kpi:hover{transform:translateY(-1px)}
.adm-kpi-top{display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--adm-muted)!important;font-size:12px!important;font-weight:600;letter-spacing:.02em}
.adm-kpi strong{display:block;margin-top:8px;font-size:22px;letter-spacing:-.03em;font-variant-numeric:tabular-nums;color:var(--adm-text)}
.adm-kpi small{display:block;margin-top:6px;color:var(--adm-muted)!important;font-size:12px}
.adm-grid-two{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(310px,.85fr);gap:15px;margin-top:15px}
.adm-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:18px 19px 11px}
.adm-panel-head h3{margin:5px 0 0;font-size:16px;letter-spacing:-.02em;color:var(--adm-text)}
.adm-panel-head select,.adm-section-intro>select{min-height:38px;border:0;border-radius:9px;background:var(--adm-surface-2);color:var(--adm-text);padding:0 10px}
.adm-bars{height:210px;display:flex;align-items:end;gap:6px;padding:18px 19px 18px}
.adm-bar-col{height:100%;flex:1;display:flex;align-items:end;justify-content:center;position:relative}
.adm-bar{width:100%;max-width:24px;min-height:5px;border-radius:6px 6px 2px 2px;background:linear-gradient(180deg,#38bdf8 0%,#2563eb 100%)!important;box-shadow:none!important}
.adm-empty-chart{height:210px;display:grid;place-items:center;color:var(--adm-muted);font-size:13px}
.adm-quick{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:10px!important;padding:0!important;margin-top:18px}
.adm-quick button{min-height:46px!important;border-radius:11px!important;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 14px!important;font-size:13px;font-weight:700}
/* Data modules */
.adm-data{width:100%}
.adm-data-toolbar{display:flex;align-items:center;gap:10px;margin:20px 28px 14px;padding:12px;border:0;border-radius:14px;background:var(--adm-surface)}
.adm-search{flex:1;max-width:560px}
.adm-data-toolbar input,.adm-data-toolbar select{height:42px!important;min-height:42px!important;border-radius:11px!important;background:var(--adm-bg)!important;border:1px solid var(--adm-border)!important;color:var(--adm-text)!important;padding:0 12px!important;outline:none}
.adm-data-toolbar input{min-width:220px;width:100%}
.adm-data-toolbar input:focus,.adm-data-toolbar select:focus{border-color:var(--adm-border-strong)!important;box-shadow:0 0 0 3px rgba(56,189,248,.16)}
.adm-table-wrap{overflow-x:auto;margin:20px 28px;border:0;border-radius:16px;background:var(--adm-surface)}
.adm-table-wrap table{width:100%;border-collapse:separate;border-spacing:0;min-width:900px}
.adm-table-wrap th{height:46px;padding:0 14px;background:var(--adm-surface-2);border-bottom:1px solid var(--adm-border);color:var(--adm-muted);font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;text-align:left;white-space:nowrap}
.adm-table-wrap td{height:54px;padding:0 14px;border-top:1px solid var(--adm-border);color:var(--adm-text);font-size:13px;font-variant-numeric:tabular-nums;vertical-align:middle;max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.adm-table-wrap tbody tr:hover td{background:rgba(56,189,248,.06)}
.adm-empty{padding:64px 24px!important;text-align:center!important;color:var(--adm-muted)!important;font-size:14px}
.adm-pagination{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 15px;border-top:1px solid var(--adm-border);color:var(--adm-muted);font-size:12px}
/* Vibrant buttons & semantic unboxed status */
.adm-badge,.adm-status{display:inline-flex;align-items:center;gap:4px;min-height:20px;padding:0;border-radius:0;background:transparent;border:0;color:var(--adm-soft);font-size:12px;font-weight:700;white-space:nowrap}
.adm-badge.success,.adm-status.success{color:#34d399}
.adm-badge.danger,.adm-status.danger{color:#fb7185}
.adm-badge.warning,.adm-status.warning{color:#fbbf24}
.adm-primary,.adm-number button,.adm-access button,.adm-action{min-height:42px;border:0!important;border-radius:11px!important;background:linear-gradient(135deg,#0ea5e9 0%,#2563eb 100%)!important;color:#fff!important;font-weight:700;font-size:13px;padding:0 14px;display:inline-flex;align-items:center;justify-content:center;gap:8px;box-shadow:0 8px 20px rgba(14,165,233,.25)!important;transition:filter .16s ease,transform .16s ease}
.adm-primary:hover,.adm-number button:hover,.adm-access button:hover,.adm-action:hover{filter:brightness(1.08);transform:translateY(-1px)}
.adm-secondary{min-height:40px;border:0!important;border-radius:11px!important;background:rgba(56,189,248,.12)!important;color:#bae6fd!important;padding:0 14px;font-size:13px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;gap:8px;box-shadow:none!important;transition:background-color .16s ease}
.adm-secondary:hover{background:rgba(56,189,248,.22)!important;color:#fff!important}
/* Settings / modal */
.adm-settings-grid{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:14px!important}
.adm-setting{min-height:106px;padding:18px!important;display:grid;gap:8px}
.adm-setting span{font-size:13px;font-weight:700;color:var(--adm-soft)}
.adm-setting p{margin:0;color:var(--adm-muted);font-size:13px}
.adm-setting input,.adm-setting select,.adm-number input,.adm-form-grid input,.adm-form-grid textarea,.adm-modal-label textarea,.adm-modal-label select{min-height:42px;border-radius:11px;background:var(--adm-bg);border:1px solid var(--adm-border);color:var(--adm-text);padding:0 12px;outline:none;font-size:14px}
.adm-setting input:focus,.adm-setting select:focus,.adm-modal-label textarea:focus,.adm-modal-label select:focus{border-color:var(--adm-border-strong);box-shadow:0 0 0 3px rgba(56,189,248,.16)}
.adm-error{margin:16px 28px 0;padding:12px 14px;border:0;border-radius:12px;background:rgba(251,113,133,.14);color:#fda4af;font-size:13px}
.adm-toast{position:fixed;right:20px;bottom:20px;z-index:100;padding:12px 16px;border:0;border-radius:12px;background:var(--adm-surface-2);color:var(--adm-text);box-shadow:0 10px 28px rgba(4,12,28,.35);font-size:13px;display:flex;align-items:center;gap:8px}
.adm-modal-backdrop{position:fixed;inset:0;z-index:90;background:rgba(4,12,28,.68);backdrop-filter:blur(6px);display:grid;place-items:center;padding:20px}
.adm-modal{width:min(620px,100%);max-height:90vh;overflow:auto;padding:22px;border:0;border-radius:18px;background:var(--adm-surface);box-shadow:0 20px 50px rgba(4,12,28,.45)}
.adm-modal-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
.adm-modal-head span{color:var(--adm-muted);font-size:10px;font-weight:700;letter-spacing:.14em}
.adm-modal-head h3{margin:4px 0 0;font-size:19px;color:var(--adm-text)}
.adm-modal-head>button{width:38px;height:38px;border-radius:10px;border:0;background:rgba(56,189,248,.12);color:#bae6fd;display:grid;place-items:center}
.adm-modal-body{padding:18px 0}
.adm-modal-context{padding:12px;border-radius:12px;background:var(--adm-bg);border:0;margin-bottom:13px}
.adm-modal-context b,.adm-modal-context small{display:block}
.adm-modal-context b{font-size:14px}
.adm-modal-context small{margin-top:4px;color:var(--adm-muted);font-size:12px}
.adm-modal-label{display:grid;gap:7px;color:var(--adm-soft);font-size:12px;font-weight:700;margin-top:13px}
.adm-modal-label textarea{padding:10px 12px;min-height:100px}
.adm-modal-foot{display:flex;justify-content:flex-end;gap:10px;padding-top:15px;border-top:1px solid var(--adm-border)}
.adm-modal-foot .ghost{min-height:40px;padding:0 14px;border-radius:10px;border:0;background:rgba(56,189,248,.12);color:#bae6fd}
.adm-loader{min-height:100vh;display:grid;place-items:center;align-content:center;gap:8px;text-align:center}
.sp-admin-visual-layer,.adm-control-center,.adm-center-control,.admin-control-center,[data-admin-control-center],.adm-bottom-controls{display:none!important}
@media(max-width:1180px){.adm-sidebar{width:228px}.adm-main{width:calc(100% - 228px);margin-left:228px}.adm-kpis{grid-template-columns:repeat(2,minmax(0,1fr))!important}.adm-quick{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
@media(max-width:820px){.adm-sidebar{transform:translateX(-100%);transition:transform .2s ease;width:276px}.adm-sidebar.open{transform:translateX(0)}.adm-main{width:100%;margin-left:0}.adm-header{min-height:66px;padding:12px 16px}.adm-mobile-toggle{display:grid}.adm-hero,.adm-table-wrap,.adm-data-toolbar{margin-left:14px;margin-right:14px}.adm-kpis,.adm-settings-grid{grid-template-columns:1fr!important}.adm-quick{grid-template-columns:1fr!important}}
@media(prefers-reduced-motion:reduce){.adm-sidebar,.adm-sidebar nav button,.adm-refresh,.adm-primary,.adm-secondary,.adm-kpi{transition:none!important}}
`}</style>;
}