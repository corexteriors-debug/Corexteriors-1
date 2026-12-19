// The seasonal offer in the email pop-up (photo-hero.js shows it, api/contact.js puts it on the lead). Change an offer here only,
// then raise ?v= on this file in index.html and commercial.html.
// Winter and fall start on the same days as the snow and leaves in seasonal.js.
// See any season at any time: add ?season=winter, spring, summer or fall to the address, then scroll.
(function () {
    var OFFERS = {
        winter: { percent: 10, service: 'snow clearing', ends: 'March 19' },
        spring: { percent: 20, service: 'window cleaning', ends: 'June 20' },
        summer: { percent: 10, service: 'interlock', ends: 'September 21' },
        fall: { percent: 20, service: 'gutter cleaning', ends: 'November 30' }
    };
    // London's date, whatever clock the visitor's device is on (standard time all year, like seasonal.js)
    function seasonFor(date) {
        var d = new Date(date.getTime() - 5 * 3600e3), md = (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
        if (md >= 1201 || md < 320) return 'winter';
        if (md < 621) return 'spring';
        return md < 922 ? 'summer' : 'fall';
    }
    function offerFor(season) {
        if (!Object.prototype.hasOwnProperty.call(OFFERS, season)) return null;
        var o = OFFERS[season];
        return { season: season, percent: o.percent, service: o.service, ends: o.ends };
    }
    if (typeof module !== 'undefined' && module.exports) { module.exports = { seasonFor: seasonFor, offerFor: offerFor }; return; }
    window.coreSeasonOffer = offerFor(new URLSearchParams(location.search).get('season')) || offerFor(seasonFor(new Date()));
})();
