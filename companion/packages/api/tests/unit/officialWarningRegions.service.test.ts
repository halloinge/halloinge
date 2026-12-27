import { describe, expect, it } from 'vitest';
import { officialWarningRegionsFromLocalities } from '../../src/apps/officialWarningRegions.service.js';

describe('official warning region lookup', () => {
  it('maps postal localities to unique warning districts', () => {
    expect(
      officialWarningRegionsFromLocalities([
        {
          postalCode: '04109',
          name: 'Leipzig',
          district: { key: '14713', name: 'Leipzig, Stadt' },
          federalState: { name: 'Sachsen' },
        },
        {
          postalCode: '04107',
          name: 'Leipzig',
          district: { key: '14713', name: 'Leipzig, Stadt' },
          federalState: { name: 'Sachsen' },
        },
      ])
    ).toEqual([
      {
        districtKey: '14713',
        locationName: 'Leipzig',
        districtName: 'Leipzig, Stadt',
        federalState: 'Sachsen',
        examplePostalCode: '04109',
      },
    ]);
  });

  it('ignores malformed administrative data', () => {
    expect(
      officialWarningRegionsFromLocalities([
        { district: { key: 'javascript:alert(1)', name: 'Unsicher' } },
        { district: { key: '14713' }, federalState: { name: 'Sachsen' } },
      ])
    ).toEqual([]);
  });
});
