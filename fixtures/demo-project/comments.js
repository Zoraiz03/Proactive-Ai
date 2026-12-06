function deliveryFee(subtotal) {
  if (subtotal >= 50) {
    return 0;
  }
  return 5;
}