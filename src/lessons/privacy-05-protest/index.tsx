import type { Lesson } from "../../os/types";
import { Callout, OpenApp } from "../../os/ui/kit";
import { PROTEST_PHOTO_NAME } from "../../content/privacy/photo";
import { custom, phone } from "../../privacy/checks";

const sentPhoto = /\/Pictures\/IMG_20261115_164210( \(\d+\))?\.jpg$/;

const lesson: Lesson = {
  id: "privacy-05-protest",
  course: "privacy-101",
  order: 5,
  title: "Protest-ready phone and photos",
  summary: "Prepare a phone for a protest, then find and remove the location hidden in a photo.",
  apps: ["phone", "files", "fileopener"],
  steps: [
    {
      title: "Before you go",
      body: () => <>
        <p>At a protest, your phone can place you there, unlock for someone else, and connect to fake cell towers. Get it ready on the simulated phone:</p>
        <ol>
          <li>Turn off <strong>Fingerprint & face unlock</strong>. A PIN is something you know. Your face or finger can be used without your consent.</li>
          <li>Turn off <strong>Allow 2G</strong>. Fake towers (IMSI catchers) force phones down to 2G to log who’s nearby.</li>
          <li>Turn on <strong>Airplane mode</strong> while you’re there. Turning the phone off or leaving it at home is better still.</li>
        </ol>
        <OpenApp app="phone">Open Phone</OpenApp>
        <Callout title="Also">Download offline maps and agree on a meeting point in advance. Most phones can start the camera from the lock screen, so you can record without unlocking. Wear plain clothes, cover anything that identifies you, and don’t trash the place.</Callout>
      </>,
      tasks: [
        { id: "biometric", text: "Turn off fingerprint and face unlock", done: phone((p) => !p.biometricUnlock) },
        { id: "2g", text: "Turn off 2G", done: phone((p) => !p.allow2g) },
        { id: "airplane", text: "Turn on Airplane mode", done: phone((p) => p.airplane) },
      ],
    },
    {
      title: "Photos tell on you",
      body: () => <>
        <p>Phones store more than the picture inside each photo file: the time, the exact GPS position, the phone model, sometimes the owner’s name. This is called <strong>metadata</strong> (the format is <strong>EXIF</strong>).</p>
        <ol>
          <li>On the phone, open <strong>Gallery</strong> and click <strong>Send to computer</strong>.</li>
          <li>In <strong>Files</strong>, open <strong>Pictures</strong> and double-click <code>{PROTEST_PHOTO_NAME}</code>.</li>
        </ol>
        <OpenApp app="files">Open Files</OpenApp>
        <p>The panel next to the picture reads the real bytes of the file. Anyone you send it to can read the same.</p>
      </>,
      tasks: [
        { id: "send", text: "Send the protest photo to ~/Pictures", done: (e) => e.type === "fs:written" && e.path.startsWith(`/home/${e.profile}/`) && sentPhoto.test(e.path) },
        { id: "inspect", text: "Find the GPS location hidden in the photo", done: custom("photo:inspected", (d) => d.gps === true) },
      ],
    },
    {
      title: "Strip it before you share",
      body: () => <>
        <p>Click <strong>Save a copy without metadata</strong>. The lab removes the metadata blocks from the file and leaves the picture untouched. Then open the new <code>-clean.jpg</code> file and check the panel.</p>
        <p>On your own phone: some messaging apps (Signal, for one) strip metadata when you send a photo, but plenty of other apps don’t. Turning off location for the camera stops it being written in the first place.</p>
        <Callout tone="warn" title="Metadata isn’t the only giveaway">Faces, tattoos, placards and street signs identify people too. Think about who is in the frame before you post, and blur faces of people who didn’t agree to be shown.</Callout>
      </>,
      tasks: [
        { id: "strip", text: "Save a copy without metadata", done: custom("photo:stripped", (d) => d.clean === true) },
        { id: "check", text: "Open the clean copy and confirm nothing is left", done: custom("photo:inspected", (d) => typeof d.path === "string" && /-clean( \(\d+\))?\.jpg$/.test(d.path) && d.segments === 0) },
      ],
      quiz: {
        question: "You post a protest photo from an app that keeps metadata. What can strangers learn from the file alone?",
        options: [
          "Where and when it was taken, and on which phone",
          "Only what is visible in the picture itself",
          "Nothing, since photos are encrypted when posted",
        ],
        answer: 0,
        explain: "EXIF metadata travels inside the file: GPS position, time, camera model, and sometimes the owner’s name and serial number.",
      },
    },
  ],
};

export default lesson;
