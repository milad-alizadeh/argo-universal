#pragma once
// Fixed two-pixel backing scale of the host test surface.
static inline CGFloat RCTCeilPixelValue(CGFloat n) { return ceil(n*2)/2; }
