const shapes = {
    feather: '<path d="M4 20c2-5 6-10 12-14M6 16c1-8 5-13 14-13 0 7-4 13-12 14M12 11h5"/>',
    notebook: '<path d="M5 3h13a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5zM9 3v18M12 8h5M12 12h4"/>',
    message: '<path d="M4 5h16v12H9l-5 4zM8 9h8M8 13h5"/>',
    window: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>',
    external: '<path d="M13 4h7v7M20 4l-9 9M10 6H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5"/>',
    logout: '<path d="M10 4H4v16h6M10 12h11M16 7l5 5-5 5"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    folders: '<path d="M3 7h6l2 2h10v10H3zM5 5h5l2 2h7"/>',
    focus: '<path d="M9 4H4v5M15 4h5v5M20 15v5h-5M4 15v5h5"/>',
    exitFocus: '<path d="M4 9h5V4M20 9h-5V4M15 20v-5h5M9 20v-5H4"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/>',
    send: '<path d="M5 13v6h14v-6M12 14V3M7 8l5-5 5 5"/>',
    cloud: '<path d="M6 18a4.5 4.5 0 0 1-.5-9 6.5 6.5 0 0 1 12-.2A4.7 4.7 0 0 1 19 18M8.5 15.5l2.5 2.5 4.5-5"/>',
    calendar: '<rect x="3.5" y="6" width="17" height="15" rx="2"/><path d="M7 3v6M17 3v6M4 11h16"/>',
    heading: '<path d="M4 5v14M13 5v14M4 12h9M16 11c.5-2 4-2 4 .5 0 1.5-4 3.3-4 6h4"/>',
    bold: '<path d="M6 4h7a4 4 0 0 1 0 8H6zm0 8h8a4 4 0 0 1 0 8H6z"/>',
    quote: '<path d="M9.5 6.5C5.5 9 4 11 4 14v3h6v-6H6m14-4.5c-4 2.5-5.5 4.5-5.5 7.5v3h6v-6h-4"/>',
    list: '<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r=".9"/><circle cx="4" cy="12" r=".9"/><circle cx="4" cy="18" r=".9"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.4"/><path d="m4 17 5-5 4 4 3-3 4 4"/>',
    sliders: '<path d="M3 7h5m4 0h9M3 17h10m4 0h4"/><circle cx="10" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    arrowLeft: '<path d="m10 6-6 6 6 6M4 12h16"/>',
    trash: '<path d="M3 7h18M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5"/>',
};

export function icon(name) {
    return '<svg class="icon" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + shapes[name] + '</svg>';
}
