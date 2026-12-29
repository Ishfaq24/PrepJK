import {createHash} from 'node:crypto';
import {validate} from './bank.mjs';

// Original practice items. References checked 2026-12-29. Approval is separate.
export function gkDrafts(){
  const rows=[];
  let subject='India GK';
  function group(topic,source,lines){
    for(const line of lines.trim().split('\n')){
      const [prompt,answer,b,c,d,explanation]=line.split('|');
      const hash=createHash('sha256').update('prepjk-gk-v1/'+prompt).digest('hex');
      const id=[hash.slice(0,8),hash.slice(8,12),'4'+hash.slice(13,16),'a'+hash.slice(17,20),hash.slice(20,32)].join('-');
      const options=[b,c,d],correct=parseInt(hash.slice(0,4),16)%4;
      options.splice(correct,0,answer);
      rows.push({id,revision:1,...validate({subject,topic,prompt,options,correct,explanation,source})});
    }
  }
  group('United Nations','https://main.un.org/securitycouncil/en/content/what-security-council',`
How many principal organs did the UN Charter establish?|Six|Four|Five|Seven|The Charter established six organs, one of which is the Security Council.
Which UN organ has primary responsibility for international peace and security?|Security Council|General Assembly|Secretariat|Trusteeship Council|The Charter assigns this responsibility to the Security Council.`);
  group('United Nations','https://main.un.org/securitycouncil/en/content/current-members',`
Which pair consists entirely of permanent UN Security Council members?|France and China|Japan and France|India and China|Brazil and Russia|France and China hold permanent seats alongside Russia, the UK and the US.
Which body elects the non-permanent members of the UN Security Council?|General Assembly|International Court of Justice|Secretariat|Economic and Social Council|The General Assembly fills the elected seats by vote.
How long is a regular elected term on the UN Security Council?|Two years|One year|Three years|Five years|An elected seat runs for a two-year term.
How many seats on the UN Security Council are non-permanent?|10|5|15|12|Of the fifteen seats, five are permanent and ten are elected.`);
  group('Indian heritage','https://whc.unesco.org/en/list/252',`
Which emperor commissioned the Taj Mahal?|Shah Jahan|Akbar|Jahangir|Humayun|Shah Jahan ordered the construction of the mausoleum in Agra.
Whose memory prompted the construction of the Taj Mahal?|Mumtaz Mahal|Nur Jahan|Jahanara Begum|Gulbadan Begum|The monument commemorates Mumtaz Mahal, wife of Shah Jahan.`);
  group('Indian heritage','https://whc.unesco.org/en/list/243/',`
Which cave complex includes the Kailasa temple in Cave 16?|Ellora|Ajanta|Elephanta|Badami|The rock-cut Kailasa temple forms part of the Ellora complex.
In which state are the Ellora Caves located?|Maharashtra|Karnataka|Madhya Pradesh|Odisha|Ellora lies in the Charanandri hills in Maharashtra.
Which religious tradition is absent from the three main cave groups at Ellora?|Sikhism|Jainism|Buddhism|Brahmanism|The three groups are Buddhist, Brahmanical and Jain.`);
  group('Indian heritage','https://whc.unesco.org/en/list/1739/',`
Which fort belongs to the UNESCO Maratha Military Landscapes of India?|Raigad|Chittorgarh|Golconda|Agra Fort|Raigad is one of the forts representing Maratha military strategy.
How many component parts form the Maratha Military Landscapes of India World Heritage property?|12|8|10|16|UNESCO lists twelve components as a single serial property.`);
  group('Current affairs 2026','https://whc.unesco.org/en/statesparties/in/',`
Which Indian Buddhist site joined the UNESCO World Heritage List in 2026?|Sarnath|Nalanda|Sanchi|Bodh Gaya|UNESCO records the Ancient Buddhist Site of Sarnath as a 2026 inscription.`);
  group('Current affairs 2026','https://www.pib.gov.in/PressReleasePage.aspx?PRID=2230952&lang=1&reg=1',`
Which venue hosted the conclusion of the India AI Impact Summit 2026?|Bharat Mandapam|Vigyan Bhawan|Yashobhoomi|India Habitat Centre|The summit concluded at Bharat Mandapam in New Delhi.`);
  group('Current affairs 2026','https://www.pib.gov.in/PressReleasePage.aspx?PRID=2236755&lang=2&reg=48',`
Which team won the 2026 ICC Men's T20 World Cup?|India|England|Australia|New Zealand|The Indian team received the Prime Minister's congratulations for its victory on 8 March 2026.`);
  group('Space missions','https://www.isro.gov.in/spadex_docking.html',`
Which capability did ISRO demonstrate with SDX-01 and SDX-02 on 16 January 2025?|Satellite docking|Lunar landing|Asteroid sampling|Solar observation|The two SpaDeX satellites joined together in orbit.`);
  group('Space missions','https://www.isro.gov.in/Mission_GSLVF16_NISAR.html',`
Which agency partnered with ISRO on the NISAR satellite?|NASA|ESA|JAXA|CNES|NISAR is a joint radar satellite project of NASA and ISRO.
What does SAR stand for in NISAR?|Synthetic Aperture Radar|Satellite Altitude Relay|Solar Array Receiver|Space Astronomy Recorder|The mission name identifies the synthetic aperture radar technique.
Which launch vehicle did ISRO designate for NISAR in July 2025?|GSLV-F16|PSLV-C58|LVM3-M4|SSLV-D3|ISRO assigned GSLV-F16 to carry NISAR from Sriharikota.`);
  group('International awards','https://www.nobelprize.org/uploads/2025/10/press-peaceprize2025.pdf',`
Who received the 2025 Nobel Peace Prize?|Maria Corina Machado|Malala Yousafzai|Narges Mohammadi|Maria Ressa|The Norwegian Nobel Committee recognised Machado for her work on democratic rights.
The 2025 Nobel Peace Prize citation concerned democratic rights in which country?|Venezuela|Argentina|Chile|Colombia|The award recognised efforts toward a peaceful democratic transition in Venezuela.`);
  group('Everyday science','https://science.nasa.gov/solar-system/planets/',`
Which planet lies between Earth and Jupiter in order from the Sun?|Mars|Venus|Saturn|Mercury|Mars is fourth from the Sun, between the third and fifth planets.
Which former ninth planet is now classified as a dwarf planet?|Pluto|Neptune|Uranus|Saturn|Pluto was reclassified when the definition of a planet changed.
Which sequence lists planets in increasing distance from the Sun?|Saturn, Uranus, Neptune|Uranus, Saturn, Neptune|Neptune, Uranus, Saturn|Saturn, Neptune, Uranus|The sixth, seventh and eighth planets are Saturn, Uranus and Neptune respectively.`);
  subject='J&K GK';
  group('Lakes','https://divcomkashmir.jk.gov.in/tourist-place/wular-lake/',`
Which river is the main source of water for Wular Lake?|Jhelum|Chenab|Ravi|Tawi|The Jhelum supplies the main inflow to Wular.
Which lake contains the island known as Zaina Lank?|Wular|Dal|Mansar|Surinsar|Zaina Lank is a small island within Wular Lake.`);
  group('Kashmir geography','https://divcomkashmir.jk.gov.in/tourist-place/pahalgam/',`
Which stream flows through the Pahalgam resort area?|Lidder|Sindh|Tawi|Ujh|The Lidder flows through the Pahalgam valley.
In which district is Pahalgam located?|Anantnag|Bandipora|Ganderbal|Baramulla|Pahalgam lies in the northeastern part of Anantnag district.`);
  group('Mughal heritage','https://divcomkashmir.jk.gov.in/tourist-place/chashma-shahi/',`
Which Srinagar garden takes its name from a royal spring?|Chashma Shahi|Nishat Bagh|Shalimar Bagh|Nasim Bagh|Chashma Shahi was laid out around a spring.
Which Mughal governor built Chashma Shahi on imperial orders?|Ali Mardan Khan|Asif Khan|Raja Man Singh|Zafar Khan|Ali Mardan Khan built the garden in 1632 under Shah Jahan.`);
  group('Jammu geography','https://fisheries.jk.gov.in/Aquariums.htm',`
Which river runs beside the Bagh-e-Bahu area of Jammu?|Tawi|Jhelum|Lidder|Kishanganga|The aquarium beside Bahu Fort stands on the bank of the Tawi.`);
  group('Regional agriculture','https://jktpo.jk.gov.in/files/kishtwar_Export_Action_plans.pdf#page=12',`
Which spice is identified in the Kishtwar district export plan as occupying about 202 hectares?|Saffron|Cardamom|Turmeric|Black pepper|The district export plan reports this cultivation area for saffron.`);
  group('Rail infrastructure','https://www.pmindia.gov.in/en/news_updates/pm-to-visit-jammu-and-kashmir-on-6th-june/',`
Which bridge in Jammu and Kashmir is India's first cable-stayed railway bridge?|Anji|Chenab|Bandra-Worli|Bogibeel|The Anji bridge introduced a cable-stayed design to Indian rail bridges.
How high is the Chenab Rail Bridge above the river according to the PMO?|359 metres|259 metres|459 metres|159 metres|The official project description gives a height of 359 metres above the river.`);
  return rows;
}
