/**
 * Plain-object stand-ins for WebHID HIDDevice, shaped like the collections the
 * drivers' isSupported() checks read (usage pages and report layouts taken from
 * the OpenMouse driver source). Each object is one HID interface; a physical
 * device shows up as several.
 */
export interface FakeHid {
  vendorId: number;
  productId: number;
  productName: string;
  opened: boolean;
  collections: HIDCollectionInfo[];
}

function collection(usagePage: number, usage: number, reports: { id: number; bytes: number }[] = []): HIDCollectionInfo {
  const r = reports.map((x) => ({ reportId: x.id, items: [{ reportSize: 8, reportCount: x.bytes }] }));
  return { usagePage, usage, inputReports: r, outputReports: r, featureReports: [], children: [] } as unknown as HIDCollectionInfo;
}

export function wooting60hePlus(): FakeHid[] {
  const base = { vendorId: 0x31e3, productId: 0x1322, productName: "Wooting 60HE+", opened: false };
  return [
    { ...base, collections: [collection(0x01, 0x06)] }, // boot keyboard
    { ...base, collections: [collection(0xff53, 0x01)] }, // analog stream
    { ...base, collections: [collection(0xff55, 0x01)] }, // config
  ];
}

export function lycanWired(): FakeHid[] {
  const base = { vendorId: 0x33e4, productId: 0x4718, productName: "LYCAN", opened: false };
  return [
    { ...base, collections: [collection(0x01, 0x02)] }, // boot mouse
    { ...base, collections: [collection(0xff02, 0x01, [{ id: 0x08, bytes: 16 }])] }, // config
  ];
}

/** The 8K receiver every newer G-Wolves mouse shares. */
export function lycanReceiver(): FakeHid[] {
  const base = { vendorId: 0x33e4, productId: 0x3854, productName: "G-Wolves 8K Receiver", opened: false };
  return [
    { ...base, collections: [collection(0x01, 0x02)] }, // boot mouse
    { ...base, collections: [collection(0xff02, 0x01, [{ id: 0x08, bytes: 16 }])] }, // config
  ];
}

export function genericKeyboard(): FakeHid[] {
  return [{ vendorId: 0x046d, productId: 0xc33f, productName: "Some Keyboard", opened: false, collections: [collection(0x01, 0x06)] }];
}

export function asHid(list: FakeHid[]): HIDDevice[] {
  return list as unknown as HIDDevice[];
}
