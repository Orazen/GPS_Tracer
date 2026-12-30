<?php

/*
| SMS setup templates per protocol, taken from published manuals.
| {apn} {host} {ip} {port} are filled in. {host} may be a domain, {ip} is always an address.
| None of these has been tried on a physical tracker in this project yet.
*/
return [
    'teltonika' => [
        'intro' => 'Text this to the SIM inside the tracker. The two spaces at the start matter: they stand in for the empty SMS login and password.',
        'steps' => [['Set SIM and server', '  setparam 2001:{apn};2002:;2003:;2004:{host};2005:{port};2006:0']],
        'alternative' => 'You can also use the Teltonika Configurator over USB or Bluetooth: GPRS tab, then APN, Domain, Port and TCP.',
        'source' => 'https://wiki.teltonika-gps.com/view/BASIC_TRACK_%26_TRACE',
    ],
    'gt06' => [
        'intro' => 'Text these one at a time to the SIM inside the tracker. It answers OK to each.',
        'steps' => [['Set SIM', 'APN,{apn}#'], ['Set server', 'SERVER,{hostmode},{host},{port},0#']],
        'source' => 'https://gps-trace.com/en/devices/concox-jm-vl03',
    ],
    'h02' => [
        'intro' => 'Text these one at a time to the SIM inside the tracker. 0000 is the factory password, so change it if yours is different.',
        'steps' => [['Set SIM', '8030000 {apn}'], ['Set server', '8040000 {ip} {port}'], ['Turn on data mode', '7100000']],
        'source' => 'https://www.plaspy.com/Devices/Trackers/SinoTrack/ST-906L',
    ],
    'gps103' => [
        'intro' => 'Text these one at a time to the SIM inside the tracker. 123456 is the factory password.',
        'steps' => [['Set SIM', 'apn123456 {apn}'], ['Set server', 'adminip123456 {ip} {port}'], ['Turn on data mode', 'gprs123456']],
        'source' => 'https://www.manualslib.com/manual/891364/Coban-Gps103-A.html',
    ],
    'meitrack' => [
        'intro' => 'Text this to the SIM inside the tracker. 0000 is the factory password.',
        'steps' => [['Set SIM and server', '0000,A21,1,{host},{port},{apn},,']],
        'source' => 'https://docs.plaspy.com/devices/meitrack/t366/configuration',
    ],
    'ruptela' => [
        'intro' => 'Text this to the SIM inside the tracker. The space at the start stands in for the empty SMS password. Check the exact form against your firmware manual.',
        'steps' => [['Set SIM and server', ' setconnection {apn},,,TCP,{ip},{port},,']],
        'alternative' => 'You can also use Ruptela Device Center over USB or Bluetooth.',
        'source' => 'https://my.ruptela.com/en/articles/9447212-basic-troubleshooting-via-sms',
    ],
];
