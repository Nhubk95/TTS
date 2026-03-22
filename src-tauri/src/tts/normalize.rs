/// Text normalization: convert numeric digits to spoken words before TTS.
///
/// Kokoro's model only ships Chinese FST files for number normalization.
/// This module provides English number-to-words conversion as a preprocessing step.

/// Convert a non-negative integer to English words.
/// Handles 0 through 999,999,999,999 (up to billions).
fn int_to_words(n: u64) -> String {
    if n == 0 {
        return "zero".to_string();
    }

    let ones = [
        "", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
        "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
        "seventeen", "eighteen", "nineteen",
    ];
    let tens = [
        "", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety",
    ];

    fn chunk_to_words(n: u64, ones: &[&str], tens: &[&str]) -> String {
        if n == 0 {
            return String::new();
        }
        if n < 20 {
            return ones[n as usize].to_string();
        }
        if n < 100 {
            let t = tens[(n / 10) as usize];
            let o = n % 10;
            if o == 0 {
                return t.to_string();
            }
            return format!("{}-{}", t, ones[o as usize]);
        }
        // n < 1000
        let h = n / 100;
        let remainder = n % 100;
        if remainder == 0 {
            return format!("{} hundred", ones[h as usize]);
        }
        format!(
            "{} hundred {}",
            ones[h as usize],
            chunk_to_words(remainder, ones, tens)
        )
    }

    let mut parts: Vec<String> = Vec::new();
    let scales = ["", "thousand", "million", "billion"];
    let mut remaining = n;
    let mut scale_idx = 0;

    while remaining > 0 && scale_idx < scales.len() {
        let chunk = remaining % 1000;
        if chunk > 0 {
            let words = chunk_to_words(chunk, &ones, &tens);
            if scales[scale_idx].is_empty() {
                parts.push(words);
            } else {
                parts.push(format!("{} {}", words, scales[scale_idx]));
            }
        }
        remaining /= 1000;
        scale_idx += 1;
    }

    parts.reverse();
    parts.join(" ")
}

/// Normalize text by replacing numeric sequences with their English word equivalents.
///
/// Handles:
/// - Integers: "12" → "twelve", "1500" → "one thousand five hundred"
/// - Decimals: "3.14" → "three point one four"
/// - Negative numbers: "-5" → "negative five"
/// - Preserves surrounding text and punctuation
pub fn normalize_numbers(text: &str) -> String {
    let mut result = String::new();
    let chars: Vec<char> = text.chars().collect();
    let len = chars.len();
    let mut i = 0;

    while i < len {
        // Check for a number starting here (optional negative sign)
        let is_negative = chars[i] == '-'
            && i + 1 < len
            && chars[i + 1].is_ascii_digit()
            // Only treat as negative if preceded by space/start (not mid-word like "abc-12")
            && (i == 0 || !chars[i - 1].is_alphanumeric());

        let start = if is_negative { i + 1 } else { i };

        if start < len && chars[start].is_ascii_digit() {
            // Collect the integer part
            let mut j = start;
            while j < len && chars[j].is_ascii_digit() {
                j += 1;
            }

            // Check for decimal point
            let has_decimal = j < len && chars[j] == '.' && j + 1 < len && chars[j + 1].is_ascii_digit();

            if has_decimal {
                // Parse integer part
                let int_str: String = chars[start..j].iter().collect();
                let int_val: u64 = int_str.parse().unwrap_or(0);

                // Collect decimal digits
                j += 1; // skip the dot
                let dec_start = j;
                while j < len && chars[j].is_ascii_digit() {
                    j += 1;
                }
                let dec_digits: String = chars[dec_start..j].iter().collect();

                // Build: "three point one four"
                let mut words = String::new();
                if is_negative {
                    words.push_str("negative ");
                }
                words.push_str(&int_to_words(int_val));
                words.push_str(" point");
                let digit_names = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
                for d in dec_digits.chars() {
                    let idx = d.to_digit(10).unwrap_or(0) as usize;
                    words.push(' ');
                    words.push_str(digit_names[idx]);
                }
                result.push_str(&words);
            } else {
                // Integer only
                let num_str: String = chars[start..j].iter().collect();
                if let Ok(val) = num_str.parse::<u64>() {
                    let mut words = String::new();
                    if is_negative {
                        words.push_str("negative ");
                    }
                    words.push_str(&int_to_words(val));
                    result.push_str(&words);
                } else {
                    // Number too large — read digit by digit
                    if is_negative {
                        result.push_str("negative ");
                    }
                    let digit_names = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
                    for (idx, d) in chars[start..j].iter().enumerate() {
                        if idx > 0 {
                            result.push(' ');
                        }
                        let di = d.to_digit(10).unwrap_or(0) as usize;
                        result.push_str(digit_names[di]);
                    }
                }
            }
            i = j;
        } else {
            result.push(chars[i]);
            i += 1;
        }
    }

    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_basic_integers() {
        assert_eq!(normalize_numbers("12"), "twelve");
        assert_eq!(normalize_numbers("0"), "zero");
        assert_eq!(normalize_numbers("100"), "one hundred");
        assert_eq!(normalize_numbers("1500"), "one thousand five hundred");
    }

    #[test]
    fn test_in_sentence() {
        assert_eq!(
            normalize_numbers("I have 3 cats and 12 dogs."),
            "I have three cats and twelve dogs."
        );
    }

    #[test]
    fn test_decimal() {
        assert_eq!(normalize_numbers("3.14"), "three point one four");
    }

    #[test]
    fn test_negative() {
        assert_eq!(normalize_numbers("-5"), "negative five");
    }

    #[test]
    fn test_large_number() {
        assert_eq!(
            normalize_numbers("1000000"),
            "one million"
        );
    }

    #[test]
    fn test_no_numbers() {
        assert_eq!(normalize_numbers("Hello world"), "Hello world");
    }

    #[test]
    fn test_preserves_punctuation() {
        assert_eq!(
            normalize_numbers("Test 42!"),
            "Test forty-two!"
        );
    }

    #[test]
    fn test_year_like() {
        assert_eq!(
            normalize_numbers("In 2024, we launched."),
            "In two thousand twenty-four, we launched."
        );
    }
}
